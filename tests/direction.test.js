const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadPlugin, query, chat, ok, sse, text } = require('./helpers');

function run(source, answer, fields = {}, stream = false, options = {}) {
    const q = query(), requests = [];
    Object.assign(q.value, { text: source, from: 'auto', to: 'auto' }, fields);
    const before = JSON.stringify(q.value);
    function reply(r) {
        requests.push(r);
        const value = typeof answer === 'function' ? answer(r.body.messages[1].content) : answer;
        if (r.streamHandler) {
            for (const content of [value.slice(0, 2), value.slice(2)]) {
                if (content) r.streamHandler({ text: sse({ choices: [{ delta: { content } }] }) });
            }
            r.handler(ok());
        } else r.handler(ok(chat(value)));
    }
    loadPlugin({ ...options, streamOutput: String(stream) }, { request: reply, streamRequest: reply }).translate(q.value);
    assert.equal(JSON.stringify(q.value), before);
    assert.equal(requests.length, 1, source);
    assert.equal(q.completions.length, 1);
    assert.equal(q.value.cancelSignal.size, 0);
    return { ...q.completions[0], frames: q.streams.map(f => text(f.result)), system: requests[0].body.messages[0].content };
}

test('automatic direction follows the source, not a same-language or stale Bob target', () => {
    for (const [source, detected, target, translation] of [
        ['Check the next report.', 'en', 'zh-Hans', '检查下一份报告。'],
        ['请核对最新报告。', 'zh-Hans', 'en', 'Please check the latest report.'],
        ['請核對下一份報告。', 'zh-Hant', 'en', 'Check the next report.'],
        ['今日天氣點呀？', 'yue', 'en', 'How is the weather today?'],
        ['記録を確認してください。', 'ja', 'zh-Hans', '请检查记录。'],
        ['東京都', 'ja', 'zh-Hans', '东京都'],
        ['저장해 주세요.', 'ko', 'zh-Hans', '请保存。'],
        ['Vérifiez le rapport.', 'fr', 'zh-Hans', '请核对报告。'],
        ['Проверьте отчёт.', 'ru', 'zh-Hans', '请检查报告。'],
        ['تحقق من الملف.', 'ar', 'zh-Hans', '请检查文件。'],
    ]) {
        const x = run(source, translation, { detectFrom: detected, detectTo: target === 'en' ? 'zh-Hans' : 'en' }, true);
        assert.equal(x.result?.from, detected, source);
        assert.equal(x.result.to, target);
        assert.equal(text(x.result), translation);
        assert.ok(x.system.includes(target === 'en' ? 'to English' : 'to 简体中文'));
        assert.equal(x.frames.at(-1), translation);
    }
});

test('strong script evidence corrects auto-detection without treating code or a product ID as prose', () => {
    for (const [source, detected, target, translation] of [
        ['请检查 OpenAI API 和 GPT-6 的设置。', 'en', 'en', 'Check the OpenAI API and GPT-6 settings.'],
        ['设置', 'en', 'en', 'Settings'],
        ['Open the file now.', 'zh-Hans', 'zh-Hans', '现在打开文件。'],
        ['Check the label “设置” in this menu.', 'en', 'zh-Hans', '检查此菜单中的“设置”标签。'],
        ['明日の予定を確認します。', 'zh-Hans', 'zh-Hans', '确认明天的计划。'],
        ['회의가 끝났어요.', 'zh-Hans', 'zh-Hans', '会议结束了。'],
        ['Merci beaucoup.', 'auto', 'zh-Hans', '非常感谢。'],
        ['请检查 `long_english_identifier`。', 'en', 'en', v => 'Check ' + v.match(/XLT_LITERAL_[A-Z0-9]+_0__/)[0] + '.'],
    ]) assert.equal(run(source, translation, { detectFrom: detected, detectTo: 'auto' }).result?.to, target, source);
});

test('valid manual targets remain usable, accidental same-language pairs do not', () => {
    for (const [from, to, source, translation, target] of [
        ['en', 'fr', 'See you tomorrow.', 'À demain.', 'fr'],
        ['en', 'en', 'See you tomorrow.', '明天见。', 'zh-Hans'],
        ['zh-Hans', 'zh-Hans', '明天见。', 'See you tomorrow.', 'en'],
        ['zh-Hans', 'zh-Hant', '明天见。', '明天見。', 'zh-Hant'],
    ]) assert.equal(run(source, translation, { from, to, detectFrom: 'ja', detectTo: 'en' }).result?.to, target);
});

test('reject echoed or wrong-script prose on buffered and streamed paths, without exposing it or replaying', () => {
    for (const stream of [false, true]) {
        for (const [source, answer, detectFrom] of [
            ['Hello', 'Hello', 'en'], ['你好', '你好', 'zh-Hans'],
            ['Open the window.', 'Please open the window.', 'en'],
            ['Use OpenAI', 'Use OpenAI', 'en'],
            ['SAVE THE DOCUMENT', 'SAVE THE DOCUMENT', 'en'],
            ['请关闭 API', '请关闭 API。', 'zh-Hans'],
            ['请确认会议时间。', '请核对会议时间。', 'zh-Hans'],
            ['Vérifiez le rapport.', 'Check the report.', 'fr'],
            ['Проверьте файл.', 'Проверьте файл.', 'ru'],
            ['記録を確認してください。', '記録を確認してください。', 'ja'],
            ['明日の予定を確認します。', '明日の計画です。', 'ja'],
        ]) {
            const x = run(source, answer, { detectFrom }, stream);
            assert.equal(x.result, undefined, source);
            assert.equal(x.error?.type, 'api');
            assert.match(x.error.message, /原文|英文|中文/);
            assert.ok(!JSON.stringify(x.error).includes(source));
            assert.ok(!x.frames.includes(answer));
        }
    }
});

test('numbers, proper names, links and code can be unchanged without becoming bogus translations', () => {
    for (const value of ['OpenAI', 'MacBook Pro', 'GPT-6.2', 'HTTP', '2026-12-18 09:30', 'XY-Z100', 'https://example.org/help', '```js\nconst t = "中文";\n```']) {
        const x = run(value, v => v.split(':\n\n').at(-1), {}, true);
        assert.equal(text(x.result), value, value);
    }
});

test('a valid translation can begin with a name, consist of a capitalized command or quote Japanese', () => {
    for (const [source, detectFrom, answer] of [
        ['Check the OpenAI API.', 'en', 'OpenAI API 已检查。'],
        ['保存', 'zh-Hans', 'SAVE'],
        ['日本語の説明', 'ja', '有关“ありがとう”的说明。'],
        ['请按下确认。', 'zh-Hans', 'Press “确认”.'],
    ]) {
        const x = run(source, answer, { detectFrom }, true);
        assert.equal(text(x.result), answer);
        assert.equal(x.frames.at(-1), answer);
    }
});

test('matching protected code cannot masquerade as English or Chinese prose', () => {
    for (const [source, detectFrom] of [['请复查 `httpRequest()`。', 'zh-Hans'], ['Review `中文字符串`.', 'en']]) {
        const x = run(source, v => v.split(':\n\n').at(-1), { detectFrom }, true);
        assert.equal(x.error?.type, 'api');
        assert.ok(!x.frames.includes(source));
    }
});

test('CPA row labels cannot mask an echo; valid responses preserve duplicate items and blank lines', () => {
    const cpa = { baseUrl: 'https://api.chordvox.com/cliproxy' };
    const source = '确认时间\n  查看文件\n\n  查看文件';
    const fields = { detectFrom: 'zh-Hans', detectTo: 'zh-Hans' };
    const echoed = run(source, v => v, fields, true, cpa);
    assert.equal(echoed.error?.type, 'api');
    assert.ok(echoed.frames.every(f => !f.includes('[[')));
    const good = run(source, '[[1]] Confirm time [[2]] View files [[3]] View files', fields, true, cpa);
    assert.equal(good.result.to, 'en');
    assert.equal(text(good.result), 'Confirm time\n  View files\n\n  View files');
});
