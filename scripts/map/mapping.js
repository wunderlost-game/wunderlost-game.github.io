import iso from 'i18n-iso-countries';

/**
 * Natural Earth features that are not simply one of the 197 countries, by feature name.
 * The value is [the country it counts for, its label]. A null country means that nobody can pick it.
 * A feature with no label becomes part of its country's shape.
 * @type {Record<string, [string | null, string?]>}
 */
export const FEATURES = {
	// No numeric code in the data, or a disputed area (spec section 5, items 1 and 4).
	Kosovo: ['XKX'],
	'N. Cyprus': ['CYP'],
	Somaliland: ['SOM'],
	// Only in the detailed map (10m). Part of the shape of their country, as on the base map,
	// so that a tap picks the same country at every zoom (owner decision, 2026-11-28).
	Akrotiri: ['CYP'],
	Dhekelia: ['CYP'],
	'Cyprus U.N. Buffer Zone': ['CYP'],
	'USNB Guantanamo Bay': ['CUB'],
	Baikonur: ['KAZ'],
	// Nobody can pick these. Antarctica is plain land with no label (owner decision, 2026-11-29).
	Antarctica: [null],
	'W. Sahara': [null, 'Western Sahara'],
	'Siachen Glacier': [null, 'Siachen Glacier'],
	'Spratly Is.': [null, 'Spratly Islands'],
	'Scarborough Reef': [null, 'Scarborough Reef'],
	'Bajo Nuevo Bank': [null, 'Bajo Nuevo Bank'],
	'Serranilla Bank': [null, 'Serranilla Bank'],
	// Territories.
	'American Samoa': ['USA', 'American Samoa'],
	Guam: ['USA', 'Guam'],
	'N. Mariana Is.': ['USA', 'Northern Mariana Islands'],
	'Puerto Rico': ['USA', 'Puerto Rico'],
	'U.S. Virgin Is.': ['USA', 'U.S. Virgin Islands'],
	'U.S. Minor Outlying Is.': ['USA', 'U.S. Minor Outlying Islands'],
	Gibraltar: ['GBR', 'Gibraltar'],
	Anguilla: ['GBR', 'Anguilla'],
	Bermuda: ['GBR', 'Bermuda'],
	'British Virgin Is.': ['GBR', 'British Virgin Islands'],
	'Cayman Is.': ['GBR', 'Cayman Islands'],
	'Falkland Is.': ['GBR', 'Falkland Islands'],
	Guernsey: ['GBR', 'Guernsey'],
	'Isle of Man': ['GBR', 'Isle of Man'],
	Jersey: ['GBR', 'Jersey'],
	Montserrat: ['GBR', 'Montserrat'],
	'Pitcairn Is.': ['GBR', 'Pitcairn Islands'],
	'S. Geo. and the Is.': ['GBR', 'South Georgia and the South Sandwich Islands'],
	'Saint Helena': ['GBR', 'Saint Helena'],
	'Turks and Caicos Is.': ['GBR', 'Turks and Caicos Islands'],
	'Br. Indian Ocean Ter.': ['MUS', 'Chagos Archipelago'],
	'Clipperton I.': ['FRA', 'Clipperton Island'],
	'Fr. Polynesia': ['FRA', 'French Polynesia'],
	'Fr. S. Antarctic Lands': ['FRA', 'French Southern and Antarctic Lands'],
	'New Caledonia': ['FRA', 'New Caledonia'],
	'St-Barthélemy': ['FRA', 'Saint Barthélemy'],
	'St-Martin': ['FRA', 'Saint Martin'],
	'St. Pierre and Miquelon': ['FRA', 'Saint Pierre and Miquelon'],
	'Wallis and Futuna Is.': ['FRA', 'Wallis and Futuna'],
	Aruba: ['NLD', 'Aruba'],
	Curaçao: ['NLD', 'Curaçao'],
	'Sint Maarten': ['NLD', 'Sint Maarten'],
	'Faeroe Is.': ['DNK', 'Faroe Islands'],
	Greenland: ['DNK', 'Greenland'],
	Åland: ['FIN', 'Åland'],
	'Cook Is.': ['NZL', 'Cook Islands'],
	Niue: ['NZL', 'Niue'],
	'Hong Kong': ['CHN', 'Hong Kong'],
	Macao: ['CHN', 'Macao'],
	'Ashmore and Cartier Is.': ['AUS', 'Ashmore and Cartier Islands'],
	'Coral Sea Is.': ['AUS', 'Coral Sea Islands'],
	'Heard I. and McDonald Is.': ['AUS', 'Heard Island and McDonald Islands'],
	'Indian Ocean Ter.': ['AUS', 'Christmas Island and Cocos Islands'],
	'Norfolk Island': ['AUS', 'Norfolk Island']
};

/** @typedef {{ code: string | null, name?: string }} Mapping */

/**
 * Finds the country that a Natural Earth feature counts for.
 * @param {{ id?: string, properties: { name: string } }} feature
 * @param {Set<string>} codes the codes of the 197 countries
 * @returns {Mapping}
 */
export function mapFeature(feature, codes) {
	const name = feature.properties.name;
	const entry = FEATURES[name];
	if (entry) return entry[1] ? { code: entry[0], name: entry[1] } : { code: entry[0] };
	const code = feature.id && iso.numericToAlpha3(feature.id);
	if (code && codes.has(code)) return { code };
	throw new Error(
		`Map feature "${name}" (id ${feature.id ?? 'none'}) has no mapping. Add it to FEATURES in scripts/map/mapping.js.`
	);
}
