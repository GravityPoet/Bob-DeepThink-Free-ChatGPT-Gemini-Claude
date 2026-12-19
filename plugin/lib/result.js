var literalTags = require('./literal-tags.js');
var languages = require('./languages.js');
var util = require('./util.js');

// Legacy thinking wrappers are metadata only at the beginning of a response.
// Tags in source documents, inline text or fenced code remain literal content.
function splitThoughtAndAnswer(rawText, sourceText) {
    var remaining = cleanInlineText(rawText);
    if (!remaining) return { answerText: '', thinkText: '' };
    if (typeof sourceText === 'string' && /^\s*<\s*(think|reasoning)(?=[\s/>])/i.test(sourceText)) {
        return { answerText: remaining, thinkText: '' };
    }
    var thoughts = [];
    while (remaining) {
        var opening = /^<\s*(think|reasoning)(?=[\s/>])[^>]*>/i.exec(remaining);
        if (!opening) {
            if (remaining.charAt(0) === '<') {
                var compact = remaining.toLowerCase().replace(/\s/g, '');
                if ('<think'.indexOf(compact) === 0 || '<reasoning'.indexOf(compact) === 0 || /^<\s*(think|reasoning)(?=[\s/>])[^>]*$/i.test(remaining)) {
                    return { answerText: '', thinkText: cleanInlineText(thoughts.join('\n\n')) };
                }
            }
            break;
        }
        var tail = remaining.slice(opening[0].length);
        var closing = new RegExp('<\\s*\\/\\s*' + opening[1] + '\\s*>', 'i').exec(tail);
        if (!closing) {
            if (cleanInlineText(tail)) thoughts.push(cleanInlineText(tail));
            return { answerText: '', thinkText: cleanInlineText(thoughts.join('\n\n')) };
        }
        var thought = cleanInlineText(tail.slice(0, closing.index));
        if (thought) thoughts.push(thought);
        remaining = cleanInlineText(tail.slice(closing.index + closing[0].length));
    }
    return { answerText: remaining, thinkText: cleanInlineText(thoughts.join('\n\n')) };
}

// Recover only explicit boundaries. An answer with no labels is usable if
// it independently supplies the exact source row count, never by word count.
function restoreList(text, layout, partial) {
    if (partial) text = text.replace(/\[(?:\[\d*\]?)?$/, '');
    var labels = /\[\[(\d+)\]\]/g, m, rows = [], start = 0, count = 0;
    function invalid() {
        if (partial) return '';
        throw new Error('上游译文的列表行缺失或顺序不符，未自动重发。');
    }
    while ((m = labels.exec(text))) {
        var value = text.slice(start, m.index).trim();
        if ((!count && value) || (count && !value) || m[1] !== String(count + 1) || count >= layout.rows.length) return invalid();
        if (count) rows.push(value);
        count++;
        start = labels.lastIndex;
    }
    if (count) {
        var tail = text.slice(start).trim();
        if (tail) rows.push(tail);
    } else {
        rows = text.split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
    }
    if ((!partial && rows.length !== layout.rows.length) || rows.length > layout.rows.length) return invalid();
    for (var i = 0; i < rows.length; i++) {
        if (/\[\[|\]\]|[\r\n]/.test(rows[i])) return invalid();
        rows[i] = layout.prefixes[i] + rows[i];
    }
    return rows.join('');
}

function translationPayload(params, answerText, thinkText, partial) {
    var direction = params.direction, lineLayout = params.lineLayout;
    var result = {
        from: direction.from,
        to: direction.to,
        toParagraphs: [],
    };

    var cleanAnswer = cleanInlineText(answerText);
    if (lineLayout && lineLayout.rows) cleanAnswer = restoreList(cleanAnswer, lineLayout, partial);
    // All transports share this gate. A prefix like "OpenAI" may still be
    // followed by a valid translation. Hold it, never fail a partial response.
    if (cleanAnswer && languages.wrongDirection(direction, cleanAnswer, params.literalTags)) {
        if (!partial) return { error: util.makeServiceError('api', '上游返回了原文或未按要求译为' +
            (direction.to === 'en' ? '英文' : '简体中文') + '，未自动重发。') };
        cleanAnswer = '';
    }
    cleanAnswer = literalTags.restore(cleanAnswer, params.literalTags, partial);
    if (cleanAnswer) {
        result.toParagraphs = [cleanAnswer];
    } else if (!partial) {
        result.toParagraphs = [''];
    }

    var cleanThink = cleanInlineText(thinkText);
    var contentFormat = params.renderFormat === 'markdown' ? 'markdown' : 'plain';
    var contentText = cleanAnswer;
    // Bob 1.21+ can render a verified pure-text line result without making
    // assumptions about paragraph wrapping. Only a complete, thought-free
    // response uses the host's lines mode; partial frames always stay plain.
    var lines = !partial && contentFormat === 'plain' && !cleanThink
        ? verifiedLines(cleanAnswer, lineLayout) : null;
    if (lines) {
        contentFormat = 'lines';
        contentText = lines.join('\n');
    }
    result.content = { format: contentFormat, text: contentText };
    if (cleanThink) {
        result.thinkInfo = {
            content: cleanThink,
        };
    }

    return { result: result };
}

function verifiedLines(text, layout) {
    if (!layout || typeof layout.lineCount !== 'number' || typeof text !== 'string') return null;
    var normalized = text.replace(/\r\n?/g, '\n');
    if (!normalized || normalized.indexOf('\n') < 0) return null;
    var lines = normalized.split('\n');
    if (lines.length !== layout.lineCount || lines.some(function (line) { return !line.trim(); })) return null;
    return lines;
}

function stripUnrequestedBold(text, sourceHasBold) {
    if (sourceHasBold || typeof text !== 'string' || (text.indexOf('**') < 0 && text.indexOf('__') < 0)) return text;
    // The source had no bold marker. Remove a model-added paired `**...**`
    // wrapper before Bob sees the result, so it cannot become unexpected bold
    // in Markdown mode or visible asterisks in plain mode. Code is protected
    // by literal-tags before this function runs.
    return text
        .replace(/(^|[^\w])\*\*(?=\S)([^\n]*?\S)\*\*/g, '$1$2')
        .replace(/(^|[^\w])__(?=\S)(?=[^_\n]*(?:\s|[^\x00-\x7F]))([^\n]*?\S)__(?=$|[^\w])/g, '$1$2');
}

function stripUnrequestedMarkup(text, sourceHasMarkup) {
    if (sourceHasMarkup || typeof text !== 'string' || text.indexOf('<') < 0) return text;
    // Models sometimes wrap ordinary OCR-like text in HTML controls (for
    // example <button>上一页</button>). When the source had no markup, these
    // tags are generated presentation noise. Keep literal source HTML
    // protected by literal-tags.js and preserve the text between the tags.
    var lines = text.split('\n');
    var fence = '';
    var output = [];
    lines.forEach(function (line) {
        if (!fence) {
            var opening = /^[ \t]*(`{3,}|~{3,})[^\r\n]*$/.exec(line);
            if (opening) {
                fence = opening[1];
                output.push(line);
                return;
            }
            output.push(stripMarkupLine(line));
            return;
        }
        output.push(line);
        var closing = /^[ \t]*(`+|~+)[ \t]*$/.exec(line);
        if (closing && closing[1].charAt(0) === fence.charAt(0) && closing[1].length >= fence.length) fence = '';
    });
    return output.join('\n').replace(/\n{3,}/g, '\n\n');
}

function stripMarkupLine(line) {
    var literals = [];
    var safe = String(line || '').replace(/(`+)([^`\r\n]*?)\1/g, function (whole) {
        literals.push(whole);
        return 'XLT_INLINE_LITERAL_' + (literals.length - 1) + '_';
    });
    safe = safe
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/<\s*\/?\s*(?:br|hr)\s*\/?>/gi, '\n')
        .replace(/<\s*\/?\s*(?:p|div|section|article|header|footer|main|aside|nav|ul|ol|li|table|thead|tbody|tfoot|tr|h[1-6])\b[^>]*>/gi, '\n')
        .replace(/<\s*\/?\s*(?!think(?:[\s/>])|reasoning(?:[\s/>])|XLT_LITERAL_)[a-z][^>]*>/gi, '');
    return safe.replace(/XLT_INLINE_LITERAL_(\d+)_/g, function (whole, index) {
        return literals[Number(index)] === undefined ? whole : literals[Number(index)];
    });
}

function mergeThinkText(baseText, incomingText) {
    var base = cleanInlineText(baseText);
    var incoming = cleanInlineText(incomingText);

    if (!base) {
        return incoming;
    }
    if (!incoming) {
        return base;
    }
    if (base === incoming) {
        return base;
    }
    if (base.indexOf(incoming) >= 0) {
        return base;
    }
    if (incoming.indexOf(base) >= 0) {
        return incoming;
    }

    return base + '\n\n' + incoming;
}

function cleanInlineText(text) {
    if (typeof text !== 'string') {
        return '';
    }
    return text
        .replace(/\r\n?/g, '\n')
        .trim();
}


module.exports = {
    splitThoughtAndAnswer: splitThoughtAndAnswer,
    translationPayload: translationPayload,
    stripUnrequestedBold: stripUnrequestedBold,
    stripUnrequestedMarkup: stripUnrequestedMarkup,
    mergeThinkText: mergeThinkText,
    cleanInlineText: cleanInlineText,
};
