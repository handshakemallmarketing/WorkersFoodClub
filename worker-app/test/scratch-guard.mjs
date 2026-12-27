// Safety: these tests DROP/TRUNCATE tables. Refuse to run against anything that does not look like a scratch database.
export function assertScratchDatabase(url) {
  const name = new URL(url).pathname.slice(1);
  if (!/(test|canon|scratch|rehearsal)/i.test(name)) throw new Error(`refusing to run destructive tests on database "${name}"`);
}
