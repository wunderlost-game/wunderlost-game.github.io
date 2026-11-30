/**
 * The version for people. package.json has three numbers (0.4.0): a large feature or rework adds 1 to the middle number, a
 * small fix adds 1 to the last number (owner, 2026-11-30: "Every large feature or rework gets a 0.x bump and minor patches &
 * bumpfixes get 0.0x"). A feature version shows two numbers ("0.4"); a fix version shows three ("0.4.1").
 */
export const versionLabel = (version: string) => version.replace(/^(\d+\.\d+)\.0$/, '$1');
