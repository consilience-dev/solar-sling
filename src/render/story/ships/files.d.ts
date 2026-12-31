/** A file that the build puts into the page as a data URL. */
declare module '*.bin?url&inline' {
  const url: string;
  export default url;
}
