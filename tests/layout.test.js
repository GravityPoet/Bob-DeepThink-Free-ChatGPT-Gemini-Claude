const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadPlugin, query, chat, ok, sse, text } = require('./helpers');

function requestFor(source, originalText, answer = '译文', options = {}, globals = {}) {
    const q = query();
    q.value.text = source;
    q.value.originalText = originalText;
    let request;
    loadPlugin({ streamOutput: 'false', ...options }, {
        request(r) {
            request = r;
            r.handler(ok(chat(answer)));
        },
    }, globals).translate(q.value);
    return { q, request };
}

test('CPA restores long label lists and retains multiple blank lines without HTML', () => {
    const labels=Array.from({length:18},(_,i)=>'Item '+i), answer=labels.map((_,i)=>'项目 '+i).join('\n');
    const {q,request}=requestFor(labels.join(' '),labels.join('\n'),answer,{baseUrl:'https://api.chordvox.com/cliproxy'});
    assert.equal(request.body.messages[1].content,labels.map((label,i)=>`[[${i+1}]] ${label}`).join('\n'));
    assert.equal(q.completions[0].result.content.format,'lines');
    assert.equal(text(requestFor('One\n\n\nTwo',undefined,'一\n\n\n二').q.completions[0].result),'一\n\n\n二');
});
const cpa = {baseUrl:'https://api.chordvox.com/cliproxy/v1'};
test('CPA preserves duplicate rows, empty lines and indentation even when the response is one paragraph',()=>{
    const original='Check progress\n  Check paths\n  Check paths\n\n\nClose settings';
    const {q,request}=requestFor(original.replace(/\s+/g,' '),original,'[[1]] 检查进度 [[2]] 检查路径 [[3]] 检查路径 [[4]] 关闭设置',cpa);
    assert.equal(request.body.messages[1].content,'[[1]] Check progress\n[[2]] Check paths\n[[3]] Check paths\n[[4]] Close settings');
    assert.match(request.body.messages[0].content,/\[\[1\]\]/);
    assert.equal(q.completions[0].result.content.format,'plain');
    assert.equal(text(q.completions[0].result),'检查进度\n  检查路径\n  检查路径\n\n\n关闭设置');
    assert.equal(q.completions[0].result.toParagraphs[0],text(q.completions[0].result));
});
test('CPA list markers never flash at any split and duplicate lines survive streaming',()=>{
    const wire='[[1]] 检查状态 [[2]] 检查状态 [[3]] 关闭设置';
    for (let i=1;i<wire.length;i++) {
        const q=query();q.value.text='Check status\nCheck status\nClose settings';let sent=0;
        loadPlugin(cpa,{streamRequest(r){sent++;for(const content of [wire.slice(0,i),wire.slice(i)])r.streamHandler({text:sse({choices:[{delta:{content}}]})});r.handler(ok());}}).translate(q.value);
        assert.equal(sent,1);assert.equal(q.completions.length,1);
        assert.equal(text(q.completions[0].result),'检查状态\n检查状态\n关闭设置');
        assert.equal(q.completions[0].result.content.format,'lines');
        assert.ok(q.streams.length>0);assert.ok(q.streams.every(p=>!/[\[\]]/.test(text(p.result))));
    }
});
test('CPA never silently loses, reorders or duplicates tagged rows, or guesses boundaries from spaces',()=>{
    const source='Save\nSave\nCancel';
    for (const value of ['[[1]] 保存 [[3]] 取消','[[1]] 保存 [[1]] 保存 [[3]] 取消','[[1]] 保存 [[2]] [[3]] 取消',
        '[[1]] 保存 [[3]] 取消 [[2]] 保存','保存 保存 取消','[[1]] 保存 [[2]] 保存 [[3]] 取消 [[4]] 多余']) {
        const {q}=requestFor(source,source,value,cpa);
        assert.equal(q.completions.length,1);assert.equal(q.completions[0].error?.type,'api');
        assert.doesNotMatch(JSON.stringify(q.completions),/\[\[\d/);
    }
    assert.equal(text(requestFor(source,source,'保存\n保存\n取消',cpa).q.completions[0].result),'保存\n保存\n取消');
});
test('CPA protects long lists but not prose, Markdown, existing bracket notation or other providers',()=>{
    const list=Array.from({length:35},(_,i)=>'Verify the generated report number '+i);
    const {request}=requestFor(list.join(' '),list.join('\n'),list.join('\n'),cpa);
    assert.ok(request.body.messages[1].content.includes('[[35]] '));
    for(const source of ['This is one sentence with three words.','## Title\n- First\n- Second','[[1]]\n[[2]]\n[[3]]', 'An English sentence that\ncontinues on this line\nwithout a list.']){
        const {request}=requestFor(source,source,'译文',cpa);
        assert.ok(request.body.messages[1].content.endsWith(source));
    }
    const other=requestFor('One\nTwo\nThree',undefined,'一\n二\n三');
    assert.equal(other.request.body.messages[1].content,'One\nTwo\nThree');
});
test('matching plain originalText restores meaningful visual lines in the request', () => {
    const source = 'Menu one Menu two Menu three';
    const original = 'Menu one\nMenu two\nMenu three';
    const { request } = requestFor(source, original);
    assert.equal(request.body.messages[1].content, original);
});

test('inconsistent originalText is never substituted for query.text', () => {
    const source = 'Menu one Menu two';
    const original = 'Menu one\nDifferent item';
    const { request } = requestFor(source, original);
    assert.equal(request.body.messages[1].content, source);
});

test('an English soft wrap stays flattened instead of becoming a forced line break', () => {
    const source = 'This is a sentence that continues naturally.';
    const original = 'This is a sentence that\ncontinues naturally.';
    const { request } = requestFor(source, original);
    assert.equal(request.body.messages[1].content, source);
});

test('five short label lines use the compact prompt while preserving the lines', () => {
    const source = 'Settings Help About Contact Support';
    const original = 'Settings\nHelp\nAbout\nContact\nSupport';
    const { request } = requestFor(source, original);
    assert.ok(request.body.messages[1].content.endsWith(original));
    assert.doesNotMatch(request.body.messages[0].content, /professional translation engine/);
});

test('compact prompts explicitly preserve line structure and repeated content', () => {
    const { request } = requestFor('One Two', 'One\nTwo');
    assert.match(request.body.messages[0].content, /line breaks/i);
    assert.match(request.body.messages[0].content, /blank line/i);
    assert.match(request.body.messages[0].content, /tabs?\s*\/\s*indentation/i);
    assert.match(request.body.messages[0].content, /duplicate line/i);
    assert.match(request.body.messages[0].content, /line order/i);
});

test('matching plain lines use Bob 1.21 lines content with a newline string', () => {
    const { q } = requestFor('One Two Three', 'One\nTwo\nThree', '一\n二\n三');
    const result = q.completions[0].result;
    assert.equal(result.content.format, 'lines');
    assert.equal(result.content.text, '一\n二\n三');
    assert.equal(typeof result.content.text, 'string');
    assert.deepEqual(Array.from(result.toParagraphs), ['一\n二\n三']);
});

test('line count mismatch falls back to plain content without guessing', () => {
    const { q } = requestFor('One Two Three', 'One\nTwo\nThree', '一\n二');
    const result = q.completions[0].result;
    assert.equal(result.content.format, 'plain');
    assert.equal(text(result), '一\n二');
});

test('blank source lines do not opt into lines content', () => {
    const { q } = requestFor('One\n\nThree', 'One\n\nThree', '一\n\n三');
    assert.equal(q.completions[0].result.content.format, 'plain');
});

test('streaming frames stay plain and only the completed matching result uses lines', () => {
    const q = query();
    q.value.text = 'One Two Three';
    q.value.originalText = 'One\nTwo\nThree';
    loadPlugin({}, {
        streamRequest(r) {
            for (const content of ['一', '\n二', '\n三']) {
                r.streamHandler({ text: sse({ choices: [{ delta: { content } }] }) });
            }
            r.handler(ok());
        },
    }).translate(q.value);
    assert.ok(q.streams.length >= 1);
    assert.ok(q.streams.every(frame => frame.result.content.format === 'plain'));
    assert.equal(q.completions[0].result.content.format, 'lines');
    assert.equal(q.completions[0].result.content.text, '一\n二\n三');
});

test('thinking output and Markdown sources keep their existing result format', () => {
    const thinking = requestFor('One Two', 'One\nTwo', '<think>Plan.</think>\n一\n二');
    assert.equal(thinking.q.completions[0].result.content.format, 'plain');
    assert.equal(thinking.q.completions[0].result.thinkInfo.content, 'Plan.');

    const markdown = query();
    markdown.value.text = 'Heading item';
    markdown.value.originalText = '# One\n# Two';
    loadPlugin({ streamOutput: 'false' }, {
        request(r) { r.handler(ok(chat('一\n二'))); },
    }).translate(markdown.value);
    assert.equal(markdown.completions[0].result.content.format, 'markdown');
});

test('Bob before 1.21 falls back to plain content even for matching lines', () => {
    const { q } = requestFor('One Two', 'One\nTwo', '一\n二', {}, { $env: { appVersion: '1.20.9' } });
    assert.equal(q.completions[0].result.content.format, 'plain');
});
