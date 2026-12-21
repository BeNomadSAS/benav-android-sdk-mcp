/**
 * @file The MCP tools: their definitions and their handlers, independent of the MCP SDK.
 *
 * Each tool is plain data (name, title, description, input fields) plus a handler that turns arguments into a
 * text answer. `transport.js` registers them with the SDK; the unit tests call the handlers directly, so the
 * tools can be tested without the SDK.
 *
 * Tools: `benav_sdk_status`, `benav_sdk_get_started`, `benav_sdk_search_docs` and `benav_sdk_get_api`, plus `benav_sdk_get_guide` to read
 * a guide section that a search found.
 *
 * Every tool is read-only, deterministic and offline.
 */

import { SEARCH_KINDS, TYPE_KINDS } from './corpus.js';
import {
    capAnswer, displayName, pickSection, renderGuide, renderGuideList, renderMatches, renderRecord, renderSearch,
    renderUndescribedMember, tableOfContents,
} from './render.js';

/** @typedef {import('./corpus.js').Corpus} Corpus */

/**
 * The text a handler returns.
 *
 * @typedef {object} ToolAnswer
 * @property {string} text Markdown answer.
 * @property {boolean} [isError] `true` when the request could not be answered (unknown name, bad section...).
 */

/**
 * An input field of a tool. The adapter turns these into the SDK's schema objects.
 *
 * @typedef {object} ToolField
 * @property {'string'|'integer'|'boolean'} type Field type.
 * @property {string} description What the field means, for the assistant.
 * @property {boolean} [required] Whether the field is mandatory.
 * @property {number} [minLength] Minimum string length.
 * @property {number} [maxLength] Maximum string length.
 * @property {number} [minimum] Minimum integer.
 * @property {number} [maximum] Maximum integer.
 * @property {string[]} [enum] Allowed values (strings).
 * @property {string|number|boolean} [default] Value used when the caller omits the field; published in the schema.
 */

/**
 * A tool definition.
 *
 * @typedef {object} ToolDefinition
 * @property {string} name Tool name.
 * @property {string} title Human-readable title.
 * @property {string} description What the tool does and when to call it, for the assistant.
 * @property {Record<string, ToolField>} input Input fields; empty for a tool without arguments.
 * @property {(corpus: Corpus, args: Record<string, any>) => ToolAnswer} handler The handler.
 */

/** Default and maximum number of search hits. */
export const DEFAULT_SEARCH_LIMIT = 8;
export const MAX_SEARCH_LIMIT = 20;

/**
 * Builds the rules an assistant must follow, for the server instructions and the status answer.
 *
 * Clients may skip the instructions (`server/discover` is optional in the 2026-07-28 revision), so the rules are
 * also returned by `benav_sdk_status` and summed up in the tool descriptions.
 *
 * @param {Corpus} corpus The corpus (for the version).
 * @returns {string} The rules, as a numbered Markdown list.
 */
export function buildRules(corpus) {
    const { version } = corpus.meta;
    return [
        `1. Check the version first. This server documents the BeNav Android SDK ${version}. Compare it with the `
            + '`msdk_version` that the app uses for its `com.benomad.sdk:*` dependencies. If they differ, say so: this '
            + "documentation may not match the app's version of the SDK.",
        '2. Write all code that uses the BeNav Android SDK in Kotlin.',
        '3. In SDK signatures, `Error` is `com.benomad.msdk.errormanager.Error`, not `kotlin.Error`; import it explicitly.',
        '4. For setup, initialization order and lifecycle, start with benav_sdk_get_started and the module guides '
            + '(benav_sdk_get_guide), then check each declaration with benav_sdk_get_api.',
        '5. Use only declarations that benav_sdk_get_api returns. When benav_sdk_search_docs finds nothing, say that the SDK has no '
            + 'such public API; never invent one.',
    ].join('\n');
}

/**
 * Builds the server instructions sent to clients that read them.
 *
 * @param {Corpus} corpus The corpus.
 * @returns {string} The instructions.
 */
export function buildInstructions(corpus) {
    const { product, version, buildType } = corpus.meta;
    return `This server answers questions about the ${product}, version ${version} (${buildType}), from its published `
        + 'API reference and module guides. It works offline and is read-only.\n\n'
        + `Rules:\n${buildRules(corpus)}`;
}

/** Reminder appended to the descriptions of the tools that return API content. */
const DESCRIPTION_RULES = 'Write the code that uses the SDK in Kotlin; `Error` in signatures is com.benomad.msdk.errormanager.Error.';

/** The names under which a request can ask for `AudioType` (see {@link AUDIO_TYPE_ANSWER}). */
const AUDIO_TYPE_NAMES = new Set(['AudioType', 'AudioType.Text', 'AudioType.File', 'com.benomad.msdk.audiomanager.AudioType']);

/**
 * The answer for `AudioType`, a public type of the SDK that the reference names but does not document, since its
 * library has no page there. An override of `InstructionsListener.onNewVocalInstruction` must import it: an answer that
 * says not to use it would contradict the documentation of that function.
 */
const AUDIO_TYPE_ANSWER = [
    '# AudioType (enum)', '',
    'A public type of the library `com.benomad.sdk:audio-manager`, without a page in this reference:', '',
    '```kotlin', 'import com.benomad.msdk.audiomanager.AudioType', '```', '',
    'It is the type of the `type` parameter of `InstructionsListener.onNewVocalInstruction` (module Navigation), which always receives '
        + '`AudioType.Text`. Its other entry is `AudioType.File`. To override that function, declare the library in your app and import '
        + 'the type.',
].join('\n');

/**
 * Builds the tool definitions for a corpus.
 *
 * @param {Corpus} corpus The corpus (module names feed the `module` field).
 * @returns {ToolDefinition[]} The tools, in the order they are listed to clients.
 */
export function buildTools(corpus) {
    const modules = corpus.moduleNames();
    return [
        {
            name: 'benav_sdk_status',
            title: 'BeNav Android SDK documentation status',
            description: 'Returns the version of the BeNav Android SDK that this server documents, its build type, '
                + 'modules and guides, and the rules for using the answers. Call it first and compare the version with the '
                + "app's msdk_version (its com.benomad.sdk dependencies).",
            input: {},
            handler: (c) => ({ text: statusText(c) }),
        },
        {
            name: 'benav_sdk_get_started',
            title: 'Getting started with the BeNav Android SDK',
            description: 'Returns how to start with the BeNav Android SDK: integration (Maven repository and dependencies), the modules, '
                + 'and the initialization order. Call it before writing setup or initialization code. '
                + DESCRIPTION_RULES,
            input: {},
            handler: (c) => ({ text: getStartedText(c) }),
        },
        {
            name: 'benav_sdk_search_docs',
            title: 'Search the BeNav Android SDK documentation',
            description: 'Searches the API reference and module guides of the BeNav Android SDK with words, a declaration name or a question. '
                + 'Returns ranked hits with an id; then call benav_sdk_get_api with an id, or benav_sdk_get_guide with a guide and '
                + 'section. ' + DESCRIPTION_RULES,
            input: {
                query: { type: 'string', description: 'Words, a class or function name, or a question.', required: true, minLength: 1, maxLength: 300 },
                module: { type: 'string', description: 'Only search this module.', enum: modules },
                kind: { type: 'string', description: 'Only return this kind of result: "type" for any class-like declaration, "guide" for guide sections.', enum: SEARCH_KINDS },
                limit: { type: 'integer', description: 'Maximum number of hits.', minimum: 1, maximum: MAX_SEARCH_LIMIT, default: DEFAULT_SEARCH_LIMIT },
            },
            handler: searchHandler,
        },
        {
            name: 'benav_sdk_get_api',
            title: 'Get a BeNav Android SDK declaration',
            description: 'Returns the exact signature and documentation of a BeNav Android SDK declaration (class, interface, object, '
                + 'enum, function, property, constructor): parameters, return value, exceptions, deprecation, and the '
                + 'members of a type. Accepts an id from benav_sdk_search_docs, a fully qualified name, Type.member or a '
                + 'simple name; an ambiguous name lists the matches. ' + DESCRIPTION_RULES,
            input: {
                symbol: { type: 'string', description: 'An id from benav_sdk_search_docs, a fully qualified name, Type.member, or a simple name.', required: true, minLength: 1, maxLength: 400 },
                members: { type: 'boolean', description: 'For a type, list its members.', default: true },
            },
            handler: getApiHandler,
        },
        {
            name: 'benav_sdk_get_guide',
            title: 'Read a BeNav Android SDK guide',
            description: 'Returns a BeNav Android SDK guide in Markdown, or one of its sections: "overview" (modules and integration), '
                + 'a module page (for example "Core" or "Mapping"), or a curated guide. Long guides return their table of '
                + 'contents first; ask again with a section id or title. ' + DESCRIPTION_RULES,
            input: {
                guide: { type: 'string', description: 'Guide name: "overview", a module name, or a guide listed by benav_sdk_status.', required: true, minLength: 1, maxLength: 100 },
                section: { type: 'string', description: 'Section id or title words; omit for the whole guide or its table of contents.', maxLength: 200 },
            },
            handler: getGuideHandler,
        },
    ];
}

/**
 * Builds the status answer.
 *
 * @param {Corpus} corpus The corpus.
 * @returns {string} Version, build type, modules, guides and rules.
 */
export function statusText(corpus) {
    const { product, version, buildType, modules, counts } = corpus.meta;
    const lines = [
        `# ${product} ${version}`,
        '',
        `Build type: ${buildType}${buildType === 'release' ? '' : ' (not a release: the API may still change)'}.`,
        `Documented declarations: ${counts.declarations}. Guides: ${counts.guides}.`,
        '',
        '## Modules',
        ...modules.map((m) => `- ${m.name} (${m.declarations} declarations)${m.summary ? `: ${m.summary}` : ''}`),
        '',
        '## Guides (benav_sdk_get_guide)',
        ...renderGuideList(corpus),
        '',
        '## Rules',
        buildRules(corpus),
    ];
    return lines.join('\n');
}

/**
 * Builds the getting-started answer.
 *
 * A curated `get-started` guide is returned as is when the corpus has one. Otherwise the answer is assembled from the
 * overview's integration section, the module list and the Core initialization section.
 *
 * @param {Corpus} corpus The corpus.
 * @returns {string} The Markdown answer.
 */
export function getStartedText(corpus) {
    const curated = corpus.guide('get-started');
    if (curated) return capAnswer(curated.text, 'ask benav_sdk_get_guide for one section of guide "get-started"');

    const parts = [`# Getting started with the ${corpus.meta.product} ${corpus.meta.version}`, ''];
    const overview = corpus.guide('overview');
    const integration = overview ? pickSection(overview, 'integration').section : null;
    if (integration) {
        parts.push(overview.text.slice(integration.start, integration.end).trim(), '');
    }
    parts.push('## Modules in this documentation', ...corpus.meta.modules.map((m) => `- ${m.name}${m.summary ? `: ${m.summary}` : ''}`), '');
    const core = corpus.guide('Core');
    const init = core ? pickSection(core, 'initialization').section ?? pickSection(core, 'initialisation').section : null;
    if (init) {
        parts.push(core.text.slice(init.start, init.end).trim(), '');
    }
    parts.push('## Next steps', '- Read the page of each module you use with benav_sdk_get_guide (for example guide "Mapping").');
    parts.push('- Check every class and function with benav_sdk_get_api before using it.', '', '## Rules', buildRules(corpus));
    return capAnswer(parts.join('\n'), 'ask benav_sdk_get_guide for guide "overview" or "Core", one section at a time');
}

/**
 * Handles `benav_sdk_search_docs`.
 *
 * @param {Corpus} corpus The corpus.
 * @param {{query: string, module?: string, kind?: string, limit?: number}} args The arguments.
 * @returns {ToolAnswer} The ranked hits.
 */
export function searchHandler(corpus, args) {
    const query = String(args.query ?? '').trim();
    if (!query) return { text: 'The query is empty.', isError: true };
    const limit = Math.min(Math.max(Number(args.limit ?? DEFAULT_SEARCH_LIMIT) || DEFAULT_SEARCH_LIMIT, 1), MAX_SEARCH_LIMIT);
    const hits = corpus.search(query, { module: args.module, kind: args.kind, limit });
    return { text: capAnswer(renderSearch(hits, query), 'lower the limit or add a module filter') };
}

/**
 * Says which other declarations share the simple name that a request used, when it got the top-level type of that
 * name (see `Corpus.resolve`): asked for `MapView`, the answer is the map view class, and this line names the
 * `MapView` state of the Android Auto navigation with its id.
 *
 * @param {Corpus} corpus The corpus.
 * @param {import('./types.js').ApiRecord[]} matches The declarations found.
 * @param {string} symbol The name asked for.
 * @returns {string} The note and a blank line, or `''`.
 */
function namesakeNote(corpus, matches, symbol) {
    const [record] = matches;
    if (matches.length !== 1 || record.parent !== null || !TYPE_KINDS.has(record.kind) || symbol.includes('.')) return '';
    const others = corpus.namesakes(record);
    if (!others.length) return '';
    const list = others.map((r) => `${displayName(r)} (${r.kind}, module ${r.module}, id \`${r.id}\`)`).join('; ');
    return `"${symbol}" also names: ${list}. This answer is the top-level ${record.kind} \`${record.fqn}\`.\n\n`;
}

/**
 * Handles `benav_sdk_get_api`.
 *
 * @param {Corpus} corpus The corpus.
 * @param {{symbol: string, members?: boolean}} args The arguments.
 * @returns {ToolAnswer} The declaration, its overloads, or the list of matches for an ambiguous name.
 */
export function getApiHandler(corpus, args) {
    const symbol = String(args.symbol ?? '').trim();
    if (!symbol) return { text: 'The symbol is empty.', isError: true };
    const matches = corpus.resolve(symbol);
    if (matches.length === 0) {
        const inherited = corpus.undescribedMember(symbol);
        if (inherited) return { text: renderUndescribedMember(corpus, inherited) };
        if (AUDIO_TYPE_NAMES.has(symbol)) return { text: AUDIO_TYPE_ANSWER };
        const hits = corpus.search(symbol, { limit: 5 }).filter((h) => h.type === 'api');
        const suggestions = hits.map((h) => `- \`${h.record.id}\``).join('\n');
        return {
            text: `No BeNav Android SDK declaration is named "${symbol}".${suggestions ? ` Closest declarations:\n${suggestions}` : ''}\n`
                + 'Do not use a declaration that benav_sdk_get_api does not return.',
            isError: true,
        };
    }
    const note = namesakeNote(corpus, matches, symbol);
    if (matches.length === 1 && args.members === false) {
        return { text: capAnswer(note + renderRecord(corpus, matches[0], { withMembers: false }), 'ask for one member by id') };
    }
    return { text: capAnswer(note + renderMatches(corpus, matches, symbol), 'ask for one declaration by id') };
}

/**
 * Handles `benav_sdk_get_guide`.
 *
 * @param {Corpus} corpus The corpus.
 * @param {{guide: string, section?: string}} args The arguments.
 * @returns {ToolAnswer} The guide, its table of contents, or one section.
 */
export function getGuideHandler(corpus, args) {
    const name = String(args.guide ?? '').trim();
    const guide = name ? corpus.guide(name) : null;
    if (!guide) {
        return { text: `No guide is named "${name}". Available guides:\n${renderGuideList(corpus).join('\n')}`, isError: true };
    }
    const { section, missing } = pickSection(guide, args.section);
    if (missing) {
        const toc = tableOfContents(guide).join('\n');
        return { text: `The guide "${guide.title}" has no section "${args.section}". Its sections:\n${toc}`, isError: true };
    }
    return { text: renderGuide(guide, section) };
}
