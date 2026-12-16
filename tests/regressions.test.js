const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadPlugin, query, sse, chat, ok, text } = require('./helpers');

function streamed(events, options = {}, end = ok()) {
    const q = query();
    const requests = [];
    const plugin = loadPlugin(options, {
        streamRequest(r) { requests.push(r); for (const e of events) r.streamHandler({ text: e }); r.handler(end); },
        request(r) { requests.push(r); r.handler(ok(chat('fallback'))); },
    });
    plugin.translate(q.value);
    return { ...q, requests };
}

test('duplicate completion, old chunks and cancellation cannot race a pending fallback', () => {
    const q=query(), requests=[];
    loadPlugin({}, { streamRequest:r=>requests.push(r), request:r=>requests.push(r) }).translate(q.value);
    const stream=requests[0]; stream.handler(ok()); stream.handler(ok());
    stream.streamHandler({text:sse({delta:'late'})});
    assert.equal(requests.length,2); assert.equal(q.streams.length,0);
    q.value.cancelSignal.send(); requests[1].handler(ok(chat('late')));
    assert.equal(q.completions.length,1); assert.match(q.completions[0].error.message,/取消/);
    assert.equal(q.value.cancelSignal.size,0);
});
test('a JSON reply delivered only to the final handler is consumed once', () => {
    for (const data of [chat('原结果'),JSON.stringify(chat('原结果'))]) {
        const q=streamed([],{},ok(data));
        assert.equal(q.requests.length,1); assert.equal(text(q.completions[0].result),'原结果');
    }
});
test('final-only SSE and binary JSON avoid a replay; trailing data after Chat stop is ignored', () => {
    const wire = ': ping\n\n' + sse({choices:[{delta:{content:'原结果'},finish_reason:'stop'}]}) + sse({delta:'late'});
    for (const data of [wire,{toUTF8:()=>JSON.stringify(chat('原结果'))}]) {
        const q=streamed([],{},ok(data));
        assert.equal(q.requests.length,1); assert.equal(text(q.completions[0].result),'原结果');
    }
});
test('malformed, failed, thinking-only, tool and refusal responses never replay or pass partial text', () => {
    for (const [chunks,end] of [
        [[],ok({error:{message:'failed'}})], [[],ok('<html>bad</html>')], [['not SSE']],
        [[sse({choices:[{delta:{reasoning_content:'thinking'}}]})]], [[sse({delta:'<think>only</think>'})]],
        [[sse({choices:[{delta:{refusal:'refused'}}]})]], [[sse({choices:[{delta:{content:'partial'},finish_reason:'tool_calls'}]})]],
        [[sse({choices:[{delta:{tool_calls:[{}]}}]})]], [[sse({delta:'<button></button>'})]],
        [[sse({type:'content_block_start',content_block:{type:'text',text:'partial'}})]],
        [[sse({type:'response.completed',response:{status:'completed',output:[{type:'message',content:[{type:'refusal'}]}]}})]],
    ]) {
        const q=streamed(chunks,{},end);
        assert.equal(q.requests.length,1,JSON.stringify(chunks));
        assert.ok(q.completions[0].error); assert.equal(q.completions.length,1);
    }
});
test('Responses snapshots replace one part only; terminal seals the answer even in one network chunk', () => {
    const part=(output_index,content_index,delta)=>({type:'response.output_text.delta',output_index,content_index,delta});
    const done=(output_index,content_index,text)=>({type:'response.output_text.done',output_index,content_index,text});
    const chunks=[part(0,0,'AA'), done(0,0,'AAA'),part(0,1,'BBB'),done(0,1,'BBB'),
        done(1,0,'100'),done(1,0,'100'),{type:'response.completed',response:{status:'completed'}},part(1,0,'late')];
    for(const input of [chunks.map(sse),[chunks.map(sse).join('')]]) {
        const q=streamed(input,{apiMode:'responses'});
        assert.equal(text(q.completions[0].result),'AAABBB100');
        assert.ok(q.streams.every(p=>!text(p.result).includes('late')));
    }
    const q=streamed([part(0,0,'wrong'),{type:'response.completed',response:{status:'completed',output_text:'correct'}}].map(sse));
    assert.equal(text(q.completions[0].result),'correct');
});
test('metadata-only Chat messages retain prior content, including intentional repeats', () => {
    const q=streamed([sse({choices:[{delta:{content:'1000'}}]}),sse({choices:[{message:{role:'assistant'}}]})]);
    assert.equal(text(q.completions[0].result),'1000');assert.equal(q.requests.length,1);
});
test('validation rejects markup-only answers and reports the actual status without leaking trimmed keys', () => {
    for(const [resp,type,match] of [
        [ok(chat('<button></button>')),'api',/译文|翻译/],
        [{response:{statusCode:401},error:{message:'error'},data:{message:'bad padded-fixture'}},'secretKey',/401/],
        [{response:{statusCode:429},data:{message:'padded-fixture'}},'api',/429/],
        [{data:{}},'network',/网络/],
    ]) {
        let answer;
        loadPlugin({apiKey:'  padded-fixture  '},{request(r){r.handler(resp);}}).pluginValidate(v=>answer=v);
        assert.equal(answer.result,false);assert.equal(answer.error.type,type);assert.match(answer.error.message,match);
        assert.doesNotMatch(JSON.stringify(answer),/padded-fixture|HTTP 0/);
    }
});
test('stream deltas preserve repeated characters (PR #1 reproduction)', () => {
    const r = streamed(['XY-Z', '10', '0'].map(content => sse({ choices: [{ delta: { content } }] })));
    assert.equal(text(r.completions[0].result), 'XY-Z100');
});
test('complete snapshots replace rather than append text', () => {
    const r = streamed([sse({ delta: 'bad' }), sse({ response: { output_text: 'correct' } })]);
    assert.equal(text(r.completions[0].result), 'correct');
});
test('structured deltas preserve token spaces', () => {
    const r = streamed(['hello', ' ', 'world'].map(t => sse({ choices: [{ delta: { content: [{ type: 'text', text: t }] } }] })));
    assert.equal(text(r.completions[0].result), 'hello world');
});
test('an unterminated final SSE line is consumed', () => {
    const r = streamed(['data: ' + JSON.stringify({ choices: [{ delta: { content: '你好' } }] })]);
    assert.equal(text(r.completions[0].result), '你好');
    assert.equal(r.requests.length, 1);
});
test('raw JSON returned to a streaming request is parsed without a second charge', () => {
    const r = streamed([JSON.stringify(chat('你好'))]);
    assert.equal(text(r.completions[0].result), '你好');
    assert.equal(r.requests.length, 1);
});
test('Responses failures after a text delta are not success', () => {
    const r = streamed([sse({ type: 'response.output_text.delta', delta: 'partial' }), sse({ type: 'response.failed', response: { status: 'failed', error: { message: 'upstream failed' } } })]);
    assert.ok(r.completions[0].error);
});
test('token-limited translations are reported as truncated', () => {
    const q = query();
    loadPlugin({ streamOutput: 'false' }, { request(r) { r.handler(ok(chat('partial', 'length'))); } }).translate(q.value);
    assert.match(q.completions[0].error?.message || '', /截断|Token|token/);
});
test('modern completion is preferred over legacy completion', () => {
    const q = query(); let legacy = 0;
    loadPlugin({ streamOutput: 'false' }, { request(r) { r.handler(ok(chat('你好'))); } }).translate(q.value, () => legacy++);
    assert.equal(q.completions.length, 1); assert.equal(legacy, 0);
});
test('cancelled streams do not restart as non-streaming requests', () => {
    const q = query(); let retried = 0;
    const p = loadPlugin({}, { streamRequest(r) { q.value.cancelSignal.send(); r.handler(ok()); }, request() { retried++; } });
    p.translate(q.value); assert.equal(retried, 0); assert.ok(q.completions[0]?.error);
});
test('synchronous transport exceptions finish once', () => {
    const q = query();
    const p = loadPlugin({ streamOutput: 'false' }, { request() { throw new Error('transport unavailable'); } });
    assert.doesNotThrow(() => p.translate(q.value)); assert.equal(q.completions.length, 1); assert.ok(q.completions[0].error);
});
test('whole endpoint determines the body protocol without rewriting preferences', () => {
    const q = query(); let request;
    const p = loadPlugin({ baseUrl: 'https://example.com/v1/responses?api-version=2026-01-01', streamOutput: 'false' }, { request(r) { request = r; r.handler(ok({ output_text: '你好' })); } });
    p.translate(q.value);
    assert.equal(request.url, 'https://example.com/v1/responses?api-version=2026-01-01');
    assert.ok(request.body.input); assert.equal(request.body.messages, undefined); assert.equal(p.$option.apiMode, 'chat_completions');
});
test('Gemini native uses Google API key header for the official host', () => {
    const q = query(); let request;
    loadPlugin({ provider: 'gemini', apiMode: 'gemini_generate_content', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', streamOutput: 'false' }, { request(r) { request=r; r.handler(ok({ candidates: [{ content: { parts: [{ text: '你好' }] } }] })); } }).translate(q.value);
    assert.equal(request.header['x-goog-api-key'], 'test-key'); assert.equal(request.header.Authorization, undefined);
});
test('formatting is preserved in Bob results', () => {
    const q = query(); const expected = '# 标题\n\n- 第一项\n  - 子项\n\n```js\n  let n = 1;\n```';
    loadPlugin({ streamOutput: 'false' }, { request(r) { r.handler(ok(chat(expected))); } }).translate(q.value);
    assert.equal(text(q.completions[0].result), expected);
});
test('validation exercises the configured translation endpoint and model', () => {
    let request, completion;
    loadPlugin({}, { request(r) { request = r; r.handler({ response: { statusCode: 404 }, data: { error: { message: 'not found' } } }); } }).pluginValidate(v => completion = v);
    assert.equal(request.method, 'POST'); assert.match(request.url, /chat\/completions$/); assert.equal(completion.result, false);
});
test('an empty or malformed host fails before sending credentials', () => {
    const q = query(); let sent = false;
    loadPlugin({ baseUrl: 'https:///' }, { request() { sent=true; }, streamRequest() { sent=true; } }).translate(q.value);
    assert.equal(sent, false); assert.ok(q.completions[0]?.error);
});
test('error diagnostics redact configured secrets and query values', () => {
    const q = query();
    loadPlugin({ apiKey: 'private-fixture-key', streamOutput: 'false', baseUrl: 'https://example.com/v1/chat/completions?key=private-query' }, { request(r) { r.handler({ response: { statusCode: 401 }, data: { error: { message: 'invalid private-fixture-key' }, echoed: 'private-query' } }); } }).translate(q.value);
    assert.doesNotMatch(JSON.stringify(q.completions), /private-fixture-key|private-query/);
});
