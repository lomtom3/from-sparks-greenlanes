// Legal status for a 4x4 on a lane.
// Rule: green only when official council data confirms vehicle rights AND no TRO
// closes it to a 4x4 on the date. Anything uncertain is amber. See design doc §5.

export const STATUS_TEXT = {
  green: 'Recorded BOAT – no closure found',
  amber: 'Unconfirmed – check before driving',
  red: 'Not for vehicles / closed to you',
};

const NO_VEHICLES = ['no', 'private', 'agricultural', 'forestry', 'destination', 'permit', 'delivery'];
const RED_DESIGNATIONS = {
  restricted_byway: 'Restricted byway – no motor vehicles',
  public_bridleway: 'Public bridleway – no motor vehicles',
  public_footpath: 'Public footpath – no motor vehicles',
};
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** Returns metres, null if absent, or NaN if present but unreadable. */
function parseWidth(value) {
  if (value === undefined || value === null || value === '') return null;
  const v = String(value).trim().replace(',', '.');
  let m = v.match(/^([\d.]+)\s*(m)?$/i);
  if (m) return parseFloat(m[1]);
  m = v.match(/^(\d+)\s*(?:ft|')\s*(?:(\d+)\s*(?:in|"))?$/i);
  if (m) return (parseInt(m[1], 10) * 12 + (parseInt(m[2] || '0', 10))) * 0.0254;
  return NaN;
}

const RESTRICTIVENESS = ['no', 'private', 'agricultural', 'forestry', 'delivery', 'permit', 'destination', 'permissive', 'designated', 'yes'];
/** Most specific access tag present (motorcar > motor_vehicle > vehicle > access), most restrictive value after splitting on ";". */
function accessValue(tags) {
  for (const key of ['motorcar', 'motor_vehicle', 'vehicle', 'access']) {
    if (tags[key] === undefined) continue;
    const vals = String(tags[key]).split(';').map((x) => x.trim()).filter(Boolean);
    vals.sort((a, b) => {
      const ia = RESTRICTIVENESS.indexOf(a);
      const ib = RESTRICTIVENESS.indexOf(b);
      return (ia < 0 ? 0 : ia) - (ib < 0 ? 0 : ib);
    });
    return vals[0];
  }
  return undefined;
}

function localDay(d) {
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}
function parseDay(str) {
  const m = String(str).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? parseInt(m[1], 10) * 10000 + parseInt(m[2], 10) * 100 + parseInt(m[3], 10) : null;
}

// Parses "1 Oct–30 Apr" style ranges. Returns null when it can't.
function parseSeason(text) {
  if (!text) return null;
  const parts = String(text).toLowerCase().split(/\s*(?:–|-|to)\s*/);
  if (parts.length !== 2) return null;
  const read = (p) => {
    const m = p.match(/(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3})/);
    if (!m) return null;
    const month = MONTHS.indexOf(m[2]);
    return month < 0 ? null : { month, day: parseInt(m[1], 10) };
  };
  const from = read(parts[0]);
  const to = read(parts[1]);
  return from && to ? { from, to } : null;
}

export function troActive(tro, date = new Date()) {
  const today = localDay(date);
  const to = tro.to_date ? parseDay(tro.to_date) : null;
  const from = tro.from_date ? parseDay(tro.from_date) : null;
  if (to !== null && today > to) return false; // end date is inclusive
  if (from !== null && today < from) return false;
  if (tro.type !== 'seasonal') return true;
  const season = parseSeason(tro.season);
  if (!season) return true; // can't read it, so assume it applies
  const v = date.getMonth() * 100 + date.getDate();
  const f = season.from.month * 100 + season.from.day;
  const t = season.to.month * 100 + season.to.day;
  return f <= t ? v >= f && v <= t : v >= f || v <= t;
}

export function troAppliesTo4x4(tro) {
  const a = String(tro.applies_to || 'all motor vehicles').toLowerCase();
  if (/motor ?cycle|motorbike|solo/.test(a) && !/all|car|4|four|vehicle/.test(a)) return false;
  return true;
}

/**
 * @param {object} tags  OpenStreetMap tags
 * @param {{vehicleWidth:number}} settings
 * @param {{official?:'BOAT'|'UCR'|null, tros?:object[], date?:Date}} context
 */
function classifyCore(tags = {}, settings = { vehicleWidth: 2.0 }, context = {}) {
  const reasons = [];
  const designation = tags.designation || '';
  const date = context.date || new Date();

  const COUNCIL_RED = { RB: 'Restricted byway', BR: 'Bridleway', FP: 'Footpath' };
  if (COUNCIL_RED[context.official]) {
    const text = `${COUNCIL_RED[context.official]} in council data – no motor vehicles`;
    return { status: 'red', label: text, reasons: [text, ...(context.officialDate ? [`Council data dated ${context.officialDate}`] : [])] };
  }

  for (const [key, text] of Object.entries(RED_DESIGNATIONS)) {
    if (designation === key) return { status: 'red', label: text, reasons: [text] };
  }
  if (tags.highway === 'bridleway' || tags.highway === 'footway' || tags.highway === 'path') {
    const text = 'Bridleway or path – no motor vehicles';
    return { status: 'red', label: text, reasons: [text] };
  }

  const mv = accessValue(tags);
  if (mv && NO_VEHICLES.includes(mv)) {
    reasons.push(`Mapped as motor vehicles "${mv}"`);
    return { status: 'red', label: 'Closed to motor vehicles', reasons };
  }

  const caveats = [];
  if (mv && !RESTRICTIVENESS.includes(mv)) caveats.push(`Unusual vehicle access value "${mv}" – check what it means on site`);
  const cat = (v) => (v === undefined ? null : NO_VEHICLES.includes(String(v).split(';')[0].trim()) ? 'no' : 'yes');
  if (tags.motorcar !== undefined && tags.motor_vehicle !== undefined && cat(tags.motorcar) !== cat(tags.motor_vehicle)) {
    caveats.push(`Access tags disagree (motorcar=${tags.motorcar}, motor_vehicle=${tags.motor_vehicle})`);
  }
  if (tags.seasonal && tags.seasonal !== 'no') caveats.push(`Seasonal access recorded (seasonal=${tags.seasonal}) – check the dates`);

  const widths = [parseWidth(tags.width), parseWidth(tags.maxwidth), parseWidth(tags.est_width)].filter((w) => w !== null);
  const readable = widths.filter((w) => !Number.isNaN(w));
  const width = readable.length ? Math.min(...readable) : null;
  if (width !== null && width < settings.vehicleWidth) {
    reasons.push(`Recorded width ${width.toFixed(1)} m is under your vehicle width ${settings.vehicleWidth} m`);
    return { status: 'red', label: 'Too narrow for your vehicle', reasons };
  }
  if (widths.some((w) => Number.isNaN(w))) caveats.push('A width is recorded but couldn\'t be read – check it fits');

  // Height, length and weight limits (e.g. low bridges, weak bridges) against your vehicle.
  const LIMITS = [
    { tag: 'maxheight', setting: 'vehicleHeight', what: 'height', unit: 'm', parse: parseWidth },
    { tag: 'maxlength', setting: 'vehicleLength', what: 'length', unit: 'm', parse: parseWidth },
    { tag: 'maxweight', setting: 'vehicleWeight', what: 'weight', unit: 't', parse: (v) => {
      if (v === undefined || v === null || v === '') return null;
      const m = String(v).trim().match(/^([\d.,]+)\s*(t|tonnes?)?$/i);
      return m ? parseFloat(m[1].replace(',', '.')) : NaN;
    } },
  ];
  for (const lim of LIMITS) {
    const v = lim.parse(tags[lim.tag]);
    const mine = Number(settings[lim.setting]);
    if (v === null || !(mine > 0)) continue;
    if (Number.isNaN(v)) { caveats.push(`A ${lim.what} limit is recorded but couldn't be read – check it`); continue; }
    if (v < mine) {
      reasons.push(`${lim.what[0].toUpperCase() + lim.what.slice(1)} limit ${v} ${lim.unit} is under your vehicle's ${mine} ${lim.unit}`);
      return { status: 'red', label: `Over the ${lim.what} limit for your vehicle`, reasons };
    }
  }
  const conditional = Object.keys(tags).filter((k) => /^(motorcar|motor_vehicle|vehicle|access)(:[a-z]+)?:conditional$/.test(k));
  for (const k of conditional) caveats.push(`Conditional restriction: ${k} = ${tags[k]}`);

  const activeTros = (context.tros || []).filter((t) => troAppliesTo4x4(t) && troActive(t, date));
  if (activeTros.length) {
    for (const t of activeTros) reasons.push(`TRO: ${t.name || 'order'} (${t.type}${t.season ? ', ' + t.season : ''})`);
    return { status: 'red', label: 'Closed by a Traffic Regulation Order', reasons };
  }

  if (context.official === 'BOAT' && context.officialPartial) {
    return { status: 'amber', label: 'Only part of this lane matches the council BOAT', reasons: ['Part of the mapped lane doesn\'t line up with the council\'s byway – the rest may not be a BOAT', 'Check the council Definitive Map before driving', ...caveats] };
  }
  if (context.official === 'BOAT' && context.officialStale) {
    return { status: 'amber', label: 'BOAT in council data – but the data is old', reasons: [`Council data dated ${context.officialDate || 'unknown'} – more than a year old`, 'Check the current Definitive Map and for TROs before driving', ...caveats] };
  }
  if (context.official && caveats.length) {
    return { status: 'amber', label: `${context.official} in council data – but restrictions recorded`, reasons: [...caveats, 'Check before driving'] };
  }
  if (context.official === 'BOAT') {
    return { status: 'green', label: 'Recorded BOAT – no closure found in our list', reasons: ['Byway Open to All Traffic in official council rights-of-way data' + (context.officialDate ? ` (dated ${context.officialDate})` : ''), 'No TRO found for a 4x4 on this date – but our TRO list is incomplete, so check the council\'s closures page and the signs on site'] };
  }
  if (context.official === 'UCR') {
    // A List of Streets records who maintains a road, not what rights exist on it.
    return { status: 'amber', label: 'UCR on council List of Streets – vehicle rights not confirmed', reasons: ['The List of Streets records maintenance, not vehicle rights', 'Check the council and for TROs before driving'] };
  }

  if (designation === 'byway_open_to_all_traffic') {
    return { status: 'amber', label: 'BOAT per OpenStreetMap – not yet checked against council data', reasons: ['Only OpenStreetMap says this is a BOAT', 'Check the council Definitive Map and for TROs before driving'] };
  }
  if (designation === 'unclassified_county_road' || designation === 'unclassified_highway') {
    return { status: 'amber', label: 'UCR per OpenStreetMap – check council List of Streets', reasons: ['Only OpenStreetMap says this is an unclassified road', 'Check the council List of Streets and for TROs before driving'] };
  }
  if (['unclassified', 'tertiary', 'residential'].includes(tags.highway)) {
    return { status: 'amber', label: 'Unsurfaced public road per OpenStreetMap – check council List of Streets', reasons: ['Mapped as a public road but not confirmed on the council List of Streets', 'Check the council List of Streets and for TROs before driving'] };
  }
  if (['yes', 'designated', 'permissive'].includes(mv)) {
    return { status: 'amber', label: 'Unrecorded – vehicle access only per OpenStreetMap', reasons: ['No recorded right of way found', 'Mapped as open to vehicles – confirm with the council before driving'] };
  }

  return {
    status: 'red',
    label: 'No recorded vehicle rights',
    reasons: ['Unrecorded track – motor vehicle rights not shown on any record (NERC Act 2006 extinguished most unrecorded rights)'],
  };
}

export function classifyWay(tags = {}, settings = { vehicleWidth: 2.0 }, context = {}) {
  return classifyCore(tags, settings, context);
}
