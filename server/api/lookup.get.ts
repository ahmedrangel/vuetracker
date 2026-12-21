const maxAge = 1 * 60 * 60 * 24 * 1000; // 1 day

export default defineCachedEventHandler(async (event) => {
  const rawURL = getQuery(event)?.url as string;

  const regex = /^(https?:\/\/)?[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}(:\d+)?(\/[^\s]*)?$/;
  if (!regex.test(rawURL)) {
    throw createError({
      status: ErrorCode.BAD_REQUEST,
      message: "Invalid URL"
    });
  }

  const { protocol, host } = parseURL(rawURL);
  const url = protocol + "//" + host;
  const config = useRuntimeConfig(event);
  const redirectedURL = (await $fetch<{ url: string }>(`${config.analyzer.proxyURL}/redirection`, {
    query: { url }
  }).catch(() => null))?.url;
  const parsedURL = parseURL(redirectedURL || url)!;
  const finalURL = `${parsedURL.protocol}//${parsedURL.host}${parsedURL.pathname || ""}`;
  const siteSlug = normalizeSITE(finalURL)?.replace("www.", "")?.replaceAll(".", "-")?.replaceAll("/", "_");
  const now = Date.now();

  const site = await selectSite(eq(tables.sites.slug, siteSlug));
  if (site && site.updatedAt >= now - maxAge) return site;

  console.info(site ? "Site outdated, updating" : "Site not found, creating");
  const result = await fetchVueTrackerProxy(finalURL);
  const parsedResultURL = parseURL(result.url);
  const siteURL = `${parsedResultURL.protocol}//${parsedResultURL.host}${parsedResultURL.pathname || ""}`;
  const siteValues = {
    slug: siteSlug,
    url: siteURL,
    hostname: result.hostname,
    domain: result.domain,
    inputURL: rawURL,
    language: result.meta?.language,
    title: result.meta?.title,
    siteName: result.meta?.siteName,
    description: result.meta?.description,
    ogImage: result.meta?.ogImage,
    isAdultContent: result.meta?.isAdultContent,
    hasSSR: result.hasSSR,
    isStatic: result.isStatic,
    vueVersion: result.vueVersion,
    updatedAt: now
  };

  const siteByURL = await selectSite(eq(tables.sites.url, siteURL));
  const siteToUpdate = siteByURL ?? site;
  let duplicateSite = siteByURL && site && siteByURL.slug !== site.slug ? site : undefined;
  let savedSite = siteToUpdate
    ? await db.update(tables.sites).set(siteValues).where(eq(tables.sites.slug, siteToUpdate.slug)).returning().get()
    : await db.insert(tables.sites).values({ ...siteValues, createdAt: now }).onConflictDoNothing().returning().get();

  if (!savedSite) {
    const [conflictedByURL, conflictedBySlug, conflictedByInput] = await Promise.all([
      selectSite(eq(tables.sites.url, siteURL)),
      selectSite(eq(tables.sites.slug, siteSlug)),
      selectSite(eq(tables.sites.inputURL, rawURL))
    ]);
    const conflictedSite = conflictedByURL ?? conflictedBySlug ?? conflictedByInput;
    if (!conflictedSite) {
      throw createError({ status: ErrorCode.NOT_FOUND, message: "Site not found" });
    }
    if (conflictedBySlug && conflictedBySlug.slug !== conflictedSite.slug) duplicateSite = conflictedBySlug;
    if (conflictedByInput && conflictedByInput.slug !== conflictedSite.slug) duplicateSite = conflictedByInput;
    savedSite = await db.update(tables.sites).set(siteValues).where(eq(tables.sites.slug, conflictedSite.slug)).returning().get();
  }

  if (!savedSite) {
    throw createError({ status: ErrorCode.NOT_FOUND, message: "Site not found" });
  }

  const { icons, technologies } = await handleSiteDataInsertion(result, savedSite.slug);
  if (duplicateSite && duplicateSite.slug !== savedSite.slug) {
    await db.delete(tables.sites).where(eq(tables.sites.slug, duplicateSite.slug)).run();
  }

  return {
    ...savedSite,
    icons,
    technologies
  };
}, {
  swr: false,
  maxAge: 3600, // Browser/KV cache 1 h
  group: "api",
  name: "lookup",
  getKey: event => normalizeSITE((getQuery(event)?.url as string))?.replace(/[-./]/g, "_"),
  shouldBypassCache: () => !!import.meta.dev
});
