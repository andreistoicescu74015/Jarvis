/**
 * Shapes shared by the knowledge base modules. Dates and times are server-local wall-clock strings
 * ('YYYY-MM-DD', 'HH:MM'): an entry says "Friday at 14:00", and no time-zone arithmetic may
 * move that.
 *
 * Keys name the nodes of the keyword graph, folded and dash-separated: a subject is `atlas`, something
 * about it is `atlas/meeting` or `atlas/report-2`. A key is `part_of` the key it extends.
 *
 * @typedef {'subject'|'activity'|'room'|'group'|'topic'} NodeKind
 *
 * @typedef {Object} KbNode
 * @property {string} key
 * @property {NodeKind} kind
 * @property {string} label   What a person reads, e.g. 'Meeting Atlas'.
 *
 * @typedef {Object} Slot                One time of an entry.
 * @property {'at'|'week'|'weekly'|'tbd'} type
 * @property {string} [date]             'at': the day.
 * @property {string} [dateTo]           'at': the last day, when it lasts several days.
 * @property {number} [weekFrom]         'week': first week, counted from 1.
 * @property {number} [weekTo]           'week': last week; equals weekFrom for a single week.
 * @property {number} [weekday]          'weekly': 1 = Monday ... 7 = Sunday.
 * @property {string} [start]            'at' and 'weekly': start time, or the deadline hour. The hours are those of each day.
 * @property {string} [end]              'at' and 'weekly': end time.
 * @property {string[]} [groups]         The groups ('101', '101/2') this time is for.
 *
 * @typedef {'event'|'deadline'|'rule'|'link'|'info'} EntryKind
 *
 * @typedef {Object} EntryFields         What an admin can say about a node.
 * @property {EntryKind} [kind]
 * @property {Slot[]} [when]
 * @property {string} [where]            As written: a room, an address, 'online'.
 * @property {string[]} [groups]         Who it is for ('101', '101/2'); absent means everyone.
 * @property {'confirmed'|'tentative'} [certainty]
 * @property {string} [until]            Last day the entry is worth showing.
 * @property {number} [points]
 * @property {string} [text]
 * @property {string} [note]
 * @property {{ label: string, url: string }[]} [urls]
 *
 * @typedef {EntryFields & {
 *   lineage: number,
 *   version: number,
 *   key: string,
 *   kind: EntryKind,
 *   certainty: 'confirmed'|'tentative',
 *   status: 'active'|'cancelled'|'retired',
 *   change: 'add'|'update'|'move'|'fix'|'cancel'|'retire'|'undo',
 *   by: string,
 *   at: number,
 * }} Entry                              One version of one fact; `lineage` is the number an admin types as #12.
 *
 * @typedef {'add'|'update'|'move'|'fix'|'cancel'|'retire'|'link'|'alias'} Verb
 *
 * @typedef {Object} Op                  One parsed statement.
 * @property {Verb} verb
 * @property {{ key: string, name?: string } | { lineage: number }} target  `name`: a new key as it was written.
 * @property {EntryFields} fields
 * @property {string[]} [to]             'link': keys; 'alias': the forms, as written.
 * @property {{ when?: Slot[], where?: string }} [was]  What the admin believes is stored now.
 * @property {number} line               1-based line the statement starts on.
 *
 * @typedef {{ n: number, monday: string }} Week  One numbered week. Numbers skip the breaks.
 *
 * @typedef {{ weeks: Week[], breaks: { from: string, to: string }[] }} Calendar
 */

export {};
