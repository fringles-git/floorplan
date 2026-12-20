// Writes one map build's files all together, or leaves the last good ones in place.
// Every file is first written to a temp file beside it (a failure there changes nothing). Then each old file is
// moved aside, the new one renamed into its place, and the moved-aside copies are deleted. If a rename fails, the
// files already swapped are put back from their moved-aside copies. The temp and moved-aside names carry the
// process id, so two builds never touch each other's files.
import fs from 'node:fs';
import path from 'node:path';

/**
 * @param {Map<string, string|Buffer>} files absolute path -> content
 * @param {{ write?: Function, rename?: Function }} [io] replaceable for tests
 */
export function writeFilesAtomic(files, { write = fs.writeFileSync, rename = fs.renameSync } = {}) {
  const tag = `.${process.pid}`;
  const staged = [];   // [temp, target]
  const moved = [];    // [target, movedAside]
  const removeTemps = () => { for (const [t] of staged) fs.rmSync(t, { force: true }); };
  try {
    for (const [target, data] of files) {
      if (fs.existsSync(target) && fs.statSync(target).isDirectory()) {
        // refused here, before anything is swapped: the same error a plain write gives
        throw Object.assign(new Error(`EISDIR: illegal operation on a directory, ${target}`), { code: 'EISDIR' });
      }
      fs.mkdirSync(path.dirname(target), { recursive: true });
      const temp = `${target}${tag}.tmp`;
      write(temp, data);
      staged.push([temp, target]);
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
        moved.push([target, aside]);
      }
      rename(temp, target);
    }
  } catch (e) {
    // put back what was swapped, then drop the temps that were not used
    for (const [target, aside] of moved.reverse()) {
      try { fs.rmSync(target, { force: true }); rename(aside, target); } catch { /* keep going: report the first error */ }
    }
    removeTemps();
    throw e;
  }
  for (const [, aside] of moved) fs.rmSync(aside, { force: true });
  return [...files.keys()];
}
