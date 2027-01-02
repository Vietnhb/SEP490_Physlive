/** The exported simulation's page, built by the plugin of the same name in vite.config.ts. */
declare module "virtual:offline-page" {
  const page: { script: string; style: string };
  export default page;
}
