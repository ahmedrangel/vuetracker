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

  let result: VueTrackerProxyResponse | null = null;

  if (!site || site.slug && site.updatedAt < now - maxAge) {
    result = await fetchVueTrackerProxy(finalURL);
  }

  if (!site) {
    console.info("Site not found in database");
    if (!result) throw createError({ status: ErrorCode.NOT_FOUND, message: "Failed to fetch site data" });
    await Promise.all([
      db.delete(tables.sites).where(eq(tables.sites.slug, siteSlug)).run()
    ]);
    const parsedResultURL = parseURL(result.url);
    const siteURL = `${parsedResultURL.protocol}//${parsedResultURL.host}${parsedResultURL.pathname}`;
    const site = await db.insert(tables.sites).values({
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
      createdAt: now,
      updatedAt: now
    }).onConflictDoNothing().returning().get();
    if (site) {
      const { icons, technologies } = await handleSiteDataInsertion(result, siteSlug);
      return {
        ...site,
        icons,
        technologies
      };
    }
    const conflictedSite = await selectSite(eq(tables.sites.url, siteURL));
    if (!conflictedSite) {
      throw createError({
        status: ErrorCode.NOT_FOUND,
        message: "Site not found"
      });
    }
    console.info("Conflicted site found, updating");
    await Promise.all([
      db.delete(tables.technologies).where(eq(tables.technologies.siteSlug, conflictedSite.slug)).run(),
      db.delete(tables.icons).where(eq(tables.icons.siteSlug, conflictedSite.slug)).run()
    ]);
    const updatedSite = await db.update(tables.sites).set({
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
    }).where(eq(tables.sites.slug, conflictedSite.slug)).returning().get();
    const { icons, technologies } = await handleSiteDataInsertion(result, siteSlug);
    return {
      ...updatedSite,
      icons,
      technologies
    };
  }

  // Site found in db but outdated
  if (site.slug && site.updatedAt < now - maxAge) {
    console.info("Site outdated, updating");
    if (!result) throw createError({ status: ErrorCode.NOT_FOUND, message: "Failed to fetch site data" });
    await Promise.all([
      db.delete(tables.technologies).where(eq(tables.technologies.siteSlug, site.slug)).run(),
      db.delete(tables.icons).where(eq(tables.icons.siteSlug, site.slug)).run()
    ]);
    const parsedResultURL = parseURL(result.url);
    const siteURL = `${parsedResultURL.protocol}//${parsedResultURL.host}${parsedResultURL.pathname}`;
    const updatedSite = await db.update(tables.sites).set({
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
    }).where(or(eq(tables.sites.slug, site.slug), eq(tables.sites.url, siteURL))).returning().get();

    const { icons, technologies } = await handleSiteDataInsertion(result, siteSlug);
    return {
      ...updatedSite,
      icons,
      technologies
    };
  }

  console.info("Site found in database and is not expired");
  return site;
}, {
  swr: false,
  maxAge: 3600, // Browser/KV cache 1 h
  group: "api",
  name: "lookup",
  getKey: event => normalizeSITE((getQuery(event)?.url as string))?.replace(/[-./]/g, "_"),
  shouldBypassCache: () => !!import.meta.dev
});
