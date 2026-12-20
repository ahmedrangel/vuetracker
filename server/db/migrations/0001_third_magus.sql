PRAGMA foreign_keys=OFF;
CREATE TABLE `__new_sites` (
	`slug` text PRIMARY KEY NOT NULL,
	`url` text NOT NULL,
	`hostname` text NOT NULL,
	`domain` text NOT NULL,
	`input_url` text NOT NULL,
	`language` text,
	`title` text,
	`site_name` text,
	`description` text,
	`og_image` text,
	`is_adult_content` integer DEFAULT false NOT NULL,
	`has_ssr` integer DEFAULT false NOT NULL,
	`is_static` integer,
	`vue_version` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);

INSERT INTO `__new_sites`("slug", "url", "hostname", "domain", "input_url", "language", "title", "site_name", "description", "og_image", "is_adult_content", "has_ssr", "is_static", "vue_version", "created_at", "updated_at") SELECT "slug", "url", "hostname", "domain", "input_url", "language", "title", "site_name", "description", "og_image", "is_adult_content", "has_ssr", "is_static", "vue_version", "created_at", "updated_at" FROM `sites`;
DROP TABLE `sites`;
ALTER TABLE `__new_sites` RENAME TO `sites`;
PRAGMA foreign_keys=ON;
CREATE UNIQUE INDEX `sites_url_unique` ON `sites` (`url`);