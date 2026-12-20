import type { CacheEntry as C } from "nitropack";
import type { ErrorCode } from "../../server/utils/errors";

export {};

declare global {
  type ErrorCode = typeof ErrorCode;
  type CacheEntry<T> = C<T> | undefined;
  interface VueTrackerTechnology {
    slug: string;
    name: string;
    type: "framework" | "module" | "plugin" | "ui" | "server";
    version?: string | null;
  }

  interface VueTrackerSiteIcons {
    url: string;
    sizes?: string | null;
  }

  interface Meta {
    description?: string | null;
    icons?: VueTrackerSiteIcons[];
    isAdultContent: boolean;
    language?: string;
    siteName?: string | null;
    title?: string;
    ogImage?: string | null;
  }

  interface VueTrackerProxyResponse {
    domain: string;
    framework?: VueTrackerTechnology;
    frameworkModules?: VueTrackerTechnology[];
    hasSSR: boolean;
    hostname: string;
    meta?: Meta;
    isAdultContent: boolean;
    isStatic?: boolean | null;
    plugins?: VueTrackerTechnology[];
    ui?: VueTrackerTechnology | null;
    server?: VueTrackerTechnology;
    url: string;
    vueVersion: string;
  }

  interface VueTrackerResponse {
    slug: string;
    hostname: string;
    url: string;
    description?: string | null;
    icons?: VueTrackerSiteIcons[];
    isAdultContent: boolean;
    language?: string;
    siteName?: string | null;
    title?: string;
    ogImage?: string | null;
    technologies: VueTrackerTechnology[];
    isStatic?: boolean | null;
    hasSSR: boolean;
    vueVersion: string;
    updatedAt: number;
    createdAt: number;
  }
}
