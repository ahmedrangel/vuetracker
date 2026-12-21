import { inArray } from "drizzle-orm";
import type { SQL } from "drizzle-orm";

export const fetchVueTrackerProxy = async (url: string) => {
  console.info("Fetching data from proxy");
  const config = useRuntimeConfig();
  const result = await $fetch<VueTrackerProxyResponse>(`${config.analyzer.proxyURL}/analyze`, {
    retry: 0,
    query: { url }
  }).catch(async (e) => {
    const { error } = e.data;
    // Cause 4 = vue not detected
    if (error?.cause?.code === 4) {
      await db.delete(tables.sites).where(eq(tables.sites.url, url)).run();
      throw createError({
        status: ErrorCode.UNPROCESSABLE_ENTITY,
        message: error?.message || "Vue not detected"
      });
    }
    // Cause 2 = unreachable URL
    if (error?.cause?.code === 2) {
      await db.delete(tables.sites).where(eq(tables.sites.url, url)).run();
      throw createError({
        status: ErrorCode.UNPROCESSABLE_ENTITY,
        message: error?.message || "Unreachable URL"
      });
    }
    throw createError({
      status: ErrorCode.INTERNAL_SERVER_ERROR,
      message: error?.message || error || "An error occurred while analyzing, please try again later"
    });
  });
  return result;
};

export const handleSiteDataInsertion = async (result: VueTrackerProxyResponse, siteSlug: string) => {
  const technologies = [], icons = [];
  if (result.framework) {
    technologies.push({
      slug: result.framework.slug,
      name: result.framework.name,
      type: "framework",
      version: result.framework?.version || null
    });
  }
  if (result.frameworkModules?.length) {
    const modulesToInsert = result.frameworkModules.map((frameworkModule) => {
      return { slug: frameworkModule.slug, name: frameworkModule.name, type: "module", version: null };
    });
    technologies.push(...modulesToInsert);
  }
  if (result.plugins?.length) {
    const pluginsToInsert = result.plugins.map((plugin) => {
      return { slug: plugin.slug, name: plugin.name, type: "plugin", version: null };
    });
    technologies.push(...pluginsToInsert);
  }
  if (result.ui) {
    technologies.push({ slug: result.ui.slug, name: result.ui.name, type: "ui", version: null });
  }
  if (result.server) {
    technologies.push({ slug: result.server.slug, name: result.server.name, type: "server", version: null });
  }
  if (result.meta?.icons?.length) {
    const iconsToInsert = result.meta.icons.map((icon) => {
      return { url: icon.url, sizes: icon.sizes ?? null };
    }).filter(icon => icon.url);
    icons.push(...iconsToInsert);
  }

  const currentTechnologies = await db.select({
    id: tables.technologies.id,
    slug: tables.technologies.slug,
    name: tables.technologies.name,
    type: tables.technologies.type,
    version: tables.technologies.version
  }).from(tables.technologies).where(eq(tables.technologies.siteSlug, siteSlug)).all();
  const technologyInserts = [];
  const technologyUpdates = [];
  const desiredTechnologies = [...new Map(technologies.map(technology => [`${technology.type}:${technology.slug}`, technology])).values()];

  for (const technology of desiredTechnologies) {
    const index = currentTechnologies.findIndex(current => current.slug === technology.slug && current.type === technology.type);
    if (index < 0) {
      technologyInserts.push({ ...technology, siteSlug, version: technology.version ?? null });
      continue;
    }

    const current = currentTechnologies[index];
    if (!current) continue;
    currentTechnologies.splice(index, 1);
    const version = technology.version ?? null;
    if (current.name !== technology.name || current.version !== version) {
      technologyUpdates.push(db.update(tables.technologies).set({ name: technology.name, version }).where(eq(tables.technologies.id, current.id)).run());
    }
  }

  const currentIcons = await db.select({
    id: tables.icons.id,
    url: tables.icons.url,
    sizes: tables.icons.sizes
  }).from(tables.icons).where(eq(tables.icons.siteSlug, siteSlug)).all();
  const iconInserts = [];
  const iconUpdates = [];
  const desiredIcons = [...new Map(icons.map(icon => [icon.url, icon])).values()];

  for (const icon of desiredIcons) {
    const index = currentIcons.findIndex(current => current.url === icon.url);
    if (index < 0) {
      iconInserts.push({ ...icon, siteSlug });
      continue;
    }

    const current = currentIcons[index];
    if (!current) continue;
    currentIcons.splice(index, 1);
    if (current.sizes !== icon.sizes) {
      iconUpdates.push(db.update(tables.icons).set({ sizes: icon.sizes }).where(eq(tables.icons.id, current.id)).run());
    }
  }

  const staleTechnologyIds = currentTechnologies.map(({ id }) => id);
  const staleIconIds = currentIcons.map(({ id }) => id);

  await Promise.all([
    ...technologyUpdates,
    technologyInserts.length ? db.insert(tables.technologies).values(technologyInserts).run() : null,
    staleTechnologyIds.length ? db.delete(tables.technologies).where(inArray(tables.technologies.id, staleTechnologyIds)).run() : null,
    ...iconUpdates,
    iconInserts.length ? db.insert(tables.icons).values(iconInserts).run() : null,
    staleIconIds.length ? db.delete(tables.icons).where(inArray(tables.icons.id, staleIconIds)).run() : null
  ]);

  return { icons: desiredIcons, technologies: desiredTechnologies };
};

export const selectSite = async (condition: SQL<unknown>) => {
  const site = await db.select({
    slug: tables.sites.slug,
    url: tables.sites.url,
    hostname: tables.sites.hostname,
    domain: tables.sites.domain,
    language: tables.sites.language,
    title: tables.sites.title,
    siteName: tables.sites.siteName,
    description: tables.sites.description,
    ogImage: tables.sites.ogImage,
    isAdultContent: tables.sites.isAdultContent,
    hasSSR: tables.sites.hasSSR,
    isStatic: tables.sites.isStatic,
    vueVersion: tables.sites.vueVersion,
    createdAt: tables.sites.createdAt,
    updatedAt: tables.sites.updatedAt
  }).from(tables.sites)
    .where(condition)
    .get() as unknown as VueTrackerResponse;

  if (!site) return;

  const [icons, technologies] = await Promise.all([
    db.select({
      url: tables.icons.url,
      sizes: tables.icons.sizes
    }).from(tables.icons).where(eq(tables.icons.siteSlug, site.slug)).all() as unknown as VueTrackerSiteIcons[],
    db.select({
      slug: tables.technologies.slug,
      name: tables.technologies.name,
      type: tables.technologies.type,
      version: tables.technologies.version
    }).from(tables.technologies).where(eq(tables.technologies.siteSlug, site.slug)).all() as unknown as VueTrackerTechnology[]
  ]);

  return {
    ...site,
    icons,
    technologies
  };
};
