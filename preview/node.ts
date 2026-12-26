/** Stands in for Node's file functions: the preview keeps everything in memory. */
const refuse = () => { throw new Error('no files in the preview'); };
export const join = (...parts: string[]) => parts.join('/'), dirname = join, basename = (path: string) => path.split('/').at(-1)!;
export { refuse as closeSync, refuse as fsyncSync, refuse as mkdirSync, refuse as openSync, refuse as readFileSync, refuse as readdirSync, refuse as renameSync, refuse as rmSync, refuse as writeFileSync };
