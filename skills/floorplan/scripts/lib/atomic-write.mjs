// Writes one map build's files all together, or leaves the last good ones in place.
// Every file is first written to a temp file beside it (a failure there changes nothing). Then each old file is
// moved aside, the new one renamed into its place, and the moved-aside copies are deleted. If anything fails during
// the swap, every target installed so far is removed, the old files are put back from their moved-aside copies, and
// the temp files are deleted. The temp and moved-aside names carry the process id, so two builds never touch each
// other's files.
import fs from 'node:fs';
import path from 'node:path';

/**
 * @param {Map<string, string|Buffer>} files absolute path -> content
 * @param {{ write?: Function, rename?: Function }} [io] replaceable for tests
 */
export function writeFilesAtomic(files, { write = fs.writeFileSync, rename = fs.renameSync } = {}) {
  const tag = `.${process.pid}`;
  const staged = [];    // [temp, target]: registered before the write, so a partial temp is removed too
  const swapped = [];   // [target, movedAside | null]: everything that may need undoing
  const removeTemps = () => { for (const [t] of staged) fs.rmSync(t, { force: true }); };
  try {
    for (const [target, data] of files) {
      if (fs.existsSync(target) && fs.statSync(target).isDirectory()) {
        // refused here, before anything is swapped: the same error a plain write gives
        throw Object.assign(new Error(`EISDIR: illegal operation on a directory, ${target}`), { code: 'EISDIR' });
      }
      fs.mkdirSync(path.dirname(target), { recursive: true });
      const temp = `${target}${tag}.tmp`;
      staged.push([temp, target]);
      write(temp, data);
    }
  } catch (e) {
    removeTemps();
    throw e;
  }
  try {
    for (const [temp, target] of staged) {
      let aside = null;
      if (fs.existsSync(target)) {
        aside = `${target}${tag}.old`;
        rename(target, aside);
      }
      swapped.push([target, aside]);
      rename(temp, target);
    }
  } catch (e) {
    // undo in reverse: remove what was installed, put back what was moved aside
    for (const [target, aside] of swapped.reverse()) {
      try {
        fs.rmSync(target, { force: true });
        if (aside) rename(aside, target);
      } catch { /* keep going: the first error is the one reported */ }
    }
    removeTemps();
    throw e;
  }
  for (const [, aside] of swapped) if (aside) fs.rmSync(aside, { force: true });
  return [...files.keys()];
}
