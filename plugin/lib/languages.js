

var SUPPORTED_LANGUAGES = [
    'auto',
    'zh-Hans',
    'zh-Hant',
    'en',
    'ja',
    'ko',
    'fr',
    'de',
    'es',
    'it',
    'pt',
    'ru',
    'ar',
    'hi',
    'th',
    'vi',
    'id',
    'ms',
    'tr',
    'nl',
    'pl',
    'uk',
    'cs',
    'da',
    'fi',
    'sv',
    'no',
    'el',
    'he',
    'hu',
    'ro',
    'sk',
    'sl',
    'bg',
    'hr',
    'sr-Cyrl',
    'sr-Latn',
    'ca',
    'fa',
    'bn',
    'ta',
    'te',
    'ml',
    'mr',
    'ur',
    'sw',
    'af',
    'is',
    'lv',
    'lt',
    'et',
    'mt',
    'cy',
    'ga',
    'yue',
    'wyw',
];

var LANGUAGE_NAMES = {
    auto: '自动检测',
    'zh-Hans': '简体中文',
    'zh-Hant': '繁体中文',
    en: 'English',
    ja: 'Japanese',
    ko: 'Korean',
    fr: 'French',
    de: 'German',
    es: 'Spanish',
    it: 'Italian',
    pt: 'Portuguese',
    ru: 'Russian',
    ar: 'Arabic',
    hi: 'Hindi',
    th: 'Thai',
    vi: 'Vietnamese',
    id: 'Indonesian',
    ms: 'Malay',
    tr: 'Turkish',
    nl: 'Dutch',
    pl: 'Polish',
    uk: 'Ukrainian',
    cs: 'Czech',
    da: 'Danish',
    fi: 'Finnish',
    sv: 'Swedish',
    no: 'Norwegian',
    el: 'Greek',
    he: 'Hebrew',
    hu: 'Hungarian',
    ro: 'Romanian',
    sk: 'Slovak',
    sl: 'Slovenian',
    bg: 'Bulgarian',
    hr: 'Croatian',
    'sr-Cyrl': 'Serbian (Cyrillic)',
    'sr-Latn': 'Serbian (Latin)',
    ca: 'Catalan',
    fa: 'Persian',
    bn: 'Bengali',
    ta: 'Tamil',
    te: 'Telugu',
    ml: 'Malayalam',
    mr: 'Marathi',
    ur: 'Urdu',
    sw: 'Swahili',
    af: 'Afrikaans',
    is: 'Icelandic',
    lv: 'Latvian',
    lt: 'Lithuanian',
    et: 'Estonian',
    mt: 'Maltese',
    cy: 'Welsh',
    ga: 'Irish',
    yue: '粤语',
    wyw: '文言文',
};

function supportLanguages() {
    return SUPPORTED_LANGUAGES.slice();
}

function languageName(code) {
    if (!code) {
        return 'auto';
    }
    return LANGUAGE_NAMES[code] || code;
}

function normalizeLanguageCode(code) {
    if (!code) {
        return '';
    }
    if (SUPPORTED_LANGUAGES.indexOf(code) >= 0) {
        return code;
    }
    if (code === 'zh') {
        return 'zh-Hans';
    }

    var lower = String(code).toLowerCase();
    if (lower === 'zh-cn' || lower === 'zh-sg') {
        return 'zh-Hans';
    }
    if (lower === 'zh-hk' || lower === 'zh-tw' || lower === 'zh-mo') {
        return 'zh-Hant';
    }

    var i;
    for (i = 0; i < SUPPORTED_LANGUAGES.length; i += 1) {
        var supported = SUPPORTED_LANGUAGES[i];
        if (String(supported).toLowerCase() === lower) {
            return supported;
        }
    }

    return '';
}

var HAN = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/;
var KANA = /[\u3041-\u3096\u30A1-\u30FA\u31F0-\u31FF\uFF66-\uFF9D]/;
var HANGUL = /[\u1100-\u11FF\u3130-\u318F\uAC00-\uD7AF]/;

function isChinese(code) {
    return code === 'zh-Hans' || code === 'zh-Hant' || code === 'yue' || code === 'wyw';
}

// Inspect the translatable part, not protected code, URLs or product IDs.
// This also keeps placeholder letters from counting as translated English.
function prose(text, meta) {
    if (meta) text = text.replace(meta.pattern, ' ');
    // Match each token once. A greedy unanchored email pattern rescans the
    // entire suffix for every character of unbroken CJK text in every frame.
    if (text.indexOf('@') >= 0) text = text.replace(/[^\s@<>]{1,64}@[^\s@<>]+/g, ' ');
    return text.replace(/(?:https?:\/\/|www\.)[^\s<>]+|<[^<>\n]+>/gi, ' ')
        .replace(/[\w.-]+/g, function (token) {
            return /[\d_]|[a-z][A-Z]/.test(token) ? ' ' : token;
        })
        .replace(/[\s#*_~`>]+/g, ' ').trim();
}

function resolveDirection(query, input) {
    var source = normalizeLanguageCode(query.from || 'auto');
    var target = normalizeLanguageCode(query.to || 'auto');
    var value = prose(input.text, input.meta);
    if (source === 'auto') {
        source = normalizeLanguageCode(query.detectFrom) || 'auto';
        // Kana and Hangul disambiguate shared Han characters. Keep a Japanese
        // detection for kanji-only names; don't label every Latin script English.
        if (KANA.test(value)) source = 'ja';
        else if (HANGUL.test(value)) source = 'ko';
        else if (HAN.test(value)) {
            var han = value.length - value.replace(/[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/g, '').length;
            var words = (value.match(/[A-Za-z\u00C0-\u024F]+/g) || []).length;
            if (source !== 'ja' && source !== 'ko' && !isChinese(source) && han > words) source = 'zh-Hans';
            else if (isChinese(source) && words > han * 2) source = 'auto';
        } else if (isChinese(source) && value) source = 'auto';
    }
    // Bob's detectTo is a suggestion, not the user's manual target. Keep an
    // explicit different target, including intentional script conversion.
    var automatic = target === 'auto' || target === source;
    if (automatic) target = isChinese(source) ? 'en' : 'zh-Hans';
    // A stand-alone acronym or a mixed-case product name with a short
    // suffix can legitimately be unchanged. An uppercase sentence cannot.
    var literal = /^[A-Z]{2,}$/.test(value) || /^[A-Za-z]+[a-z][A-Z]\w* (?:Pro|Max|Air|Plus|Ultra)$/.test(input.text.trim());
    var natural = !literal && (/[a-z\u00C0-\u024F\u0370-\u052F\u0590-\u0EFF]{2,}/i.test(value) || HAN.test(value) || KANA.test(value) || HANGUL.test(value));
    return { from: source, to: target, automatic: automatic, sourceText: natural ? value.toLowerCase() : '' };
}

function wrongDirection(direction, text, meta) {
    if (!direction.sourceText) return false;
    var target = direction.to;
    if (target !== 'en' && target !== 'zh-Hans') return false;
    var answer = prose(text, meta);
    if (!direction.automatic) {
        // A manual language pair can be used for conversion or formatting.
        // Only block a clear echo of ordinary source-language prose here.
        return answer.toLowerCase() === direction.sourceText &&
            (target === 'en' ? HAN.test(answer) : !HAN.test(answer) && !/[_`]/.test(text));
    }
    if (answer.toLowerCase() === direction.sourceText) return true;
    if (target === 'en') {
        // A retained acronym in otherwise Chinese prose is not a translation.
        if (HAN.test(answer)) answer = answer.replace(/\b[A-Z]{2,}\b/g, '');
        return !/[a-z]/i.test(answer);
    }
    if (!HAN.test(answer)) return true;
    if (direction.from !== 'ja' || !KANA.test(answer)) return false;
    return KANA.test(answer.replace(/[「『“][^「『“」』”]*[」』”]/g, ''));
}

module.exports = {
    resolveDirection: resolveDirection,
    wrongDirection: wrongDirection,
    supportLanguages: supportLanguages,
    languageName: languageName,
    normalizeLanguageCode: normalizeLanguageCode,
    SUPPORTED_LANGUAGES: SUPPORTED_LANGUAGES,
    LANGUAGE_NAMES: LANGUAGE_NAMES,
};
