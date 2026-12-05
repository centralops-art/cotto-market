// Image files imported as modules (Metro resolves them to an asset id that
// React Native's <Image source> accepts). Used by src/lib/logo.ts.
declare module "*.png" {
  const asset: number;
  export default asset;
}
