// Single source of truth for the product name.
export const APP_NAME = 'ToneSync';
/** Name split for the two-tone wordmark: "Tone" + "Sync". */
export const BRAND_PARTS: [string, string] = ['Tone', 'Sync'];
/** True when served from dynamicvibe.net (or a local DVP preview under /tonesync/). */
export const ON_DVP = typeof location !== 'undefined' && (/dynamicvibe\.net$/.test(location.hostname) || location.pathname.startsWith('/tonesync/'));
/** Where the DVP mark links to. */
export const DVP_HOME = ON_DVP ? '/' : 'https://dynamicvibe.net/';
/** The illustrated guide on the DVP site. */
export const GUIDE_URL = ON_DVP ? '/tonesync/guide.html' : 'https://dynamicvibe.net/tonesync/guide.html';
