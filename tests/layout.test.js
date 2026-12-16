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
    assert.equal(request.body.messages[1].content,labels.join('\n'));
    assert.equal(q.completions[0].result.content.format,'lines');
    assert.equal(text(requestFor('One\n\n\nTwo',undefined,'一\n\n\n二').q.completions[0].result),'一\n\n\n二');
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
