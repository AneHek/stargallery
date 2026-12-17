declare module 'astro:content' {
	interface RenderResult {
		Content: import('astro/runtime/server/index.js').AstroComponentFactory;
		headings: import('astro').MarkdownHeading[];
		remarkPluginFrontmatter: Record<string, any>;
	}
	interface Render {
		'.md': Promise<RenderResult>;
	}

	export interface RenderedContent {
		html: string;
		metadata?: {
			imagePaths: Array<string>;
			[key: string]: unknown;
		};
	}
}

declare module 'astro:content' {
	type Flatten<T> = T extends { [K: string]: infer U } ? U : never;

	export type CollectionKey = keyof AnyEntryMap;
	export type CollectionEntry<C extends CollectionKey> = Flatten<AnyEntryMap[C]>;

	export type ContentCollectionKey = keyof ContentEntryMap;
	export type DataCollectionKey = keyof DataEntryMap;

	type AllValuesOf<T> = T extends any ? T[keyof T] : never;
	type ValidContentEntrySlug<C extends keyof ContentEntryMap> = AllValuesOf<
		ContentEntryMap[C]
	>['slug'];

	/** @deprecated Use `getEntry` instead. */
	export function getEntryBySlug<
		C extends keyof ContentEntryMap,
		E extends ValidContentEntrySlug<C> | (string & {}),
	>(
		collection: C,
		// Note that this has to accept a regular string too, for SSR
		entrySlug: E,
	): E extends ValidContentEntrySlug<C>
		? Promise<CollectionEntry<C>>
		: Promise<CollectionEntry<C> | undefined>;

	/** @deprecated Use `getEntry` instead. */
	export function getDataEntryById<C extends keyof DataEntryMap, E extends keyof DataEntryMap[C]>(
		collection: C,
		entryId: E,
	): Promise<CollectionEntry<C>>;

	export function getCollection<C extends keyof AnyEntryMap, E extends CollectionEntry<C>>(
		collection: C,
		filter?: (entry: CollectionEntry<C>) => entry is E,
	): Promise<E[]>;
	export function getCollection<C extends keyof AnyEntryMap>(
		collection: C,
		filter?: (entry: CollectionEntry<C>) => unknown,
	): Promise<CollectionEntry<C>[]>;

	export function getEntry<
		C extends keyof ContentEntryMap,
		E extends ValidContentEntrySlug<C> | (string & {}),
	>(entry: {
		collection: C;
		slug: E;
	}): E extends ValidContentEntrySlug<C>
		? Promise<CollectionEntry<C>>
		: Promise<CollectionEntry<C> | undefined>;
	export function getEntry<
		C extends keyof DataEntryMap,
		E extends keyof DataEntryMap[C] | (string & {}),
	>(entry: {
		collection: C;
		id: E;
	}): E extends keyof DataEntryMap[C]
		? Promise<DataEntryMap[C][E]>
		: Promise<CollectionEntry<C> | undefined>;
	export function getEntry<
		C extends keyof ContentEntryMap,
		E extends ValidContentEntrySlug<C> | (string & {}),
	>(
		collection: C,
		slug: E,
	): E extends ValidContentEntrySlug<C>
		? Promise<CollectionEntry<C>>
		: Promise<CollectionEntry<C> | undefined>;
	export function getEntry<
		C extends keyof DataEntryMap,
		E extends keyof DataEntryMap[C] | (string & {}),
	>(
		collection: C,
		id: E,
	): E extends keyof DataEntryMap[C]
		? Promise<DataEntryMap[C][E]>
		: Promise<CollectionEntry<C> | undefined>;

	/** Resolve an array of entry references from the same collection */
	export function getEntries<C extends keyof ContentEntryMap>(
		entries: {
			collection: C;
			slug: ValidContentEntrySlug<C>;
		}[],
	): Promise<CollectionEntry<C>[]>;
	export function getEntries<C extends keyof DataEntryMap>(
		entries: {
			collection: C;
			id: keyof DataEntryMap[C];
		}[],
	): Promise<CollectionEntry<C>[]>;

	export function render<C extends keyof AnyEntryMap>(
		entry: AnyEntryMap[C][string],
	): Promise<RenderResult>;

	export function reference<C extends keyof AnyEntryMap>(
		collection: C,
	): import('astro/zod').ZodEffects<
		import('astro/zod').ZodString,
		C extends keyof ContentEntryMap
			? {
					collection: C;
					slug: ValidContentEntrySlug<C>;
				}
			: {
					collection: C;
					id: keyof DataEntryMap[C];
				}
	>;
	// Allow generic `string` to avoid excessive type errors in the config
	// if `dev` is not running to update as you edit.
	// Invalid collection names will be caught at build time.
	export function reference<C extends string>(
		collection: C,
	): import('astro/zod').ZodEffects<import('astro/zod').ZodString, never>;

	type ReturnTypeOrOriginal<T> = T extends (...args: any[]) => infer R ? R : T;
	type InferEntrySchema<C extends keyof AnyEntryMap> = import('astro/zod').infer<
		ReturnTypeOrOriginal<Required<ContentConfig['collections'][C]>['schema']>
	>;

	type ContentEntryMap = {
		
	};

	type DataEntryMap = {
		"airport": {
"2024/airport": {
	id: "2024/airport";
  collection: "airport";
  data: InferEntrySchema<"airport">
};
"2025/airport": {
	id: "2025/airport";
  collection: "airport";
  data: InferEntrySchema<"airport">
};
"2026/airport": {
	id: "2026/airport";
  collection: "airport";
  data: InferEntrySchema<"airport">
};
};
"candid": Record<string, {
  id: string;
  collection: "candid";
  data: InferEntrySchema<"candid">;
}>;
"daily": {
"2016/daily": {
	id: "2016/daily";
  collection: "daily";
  data: InferEntrySchema<"daily">
};
"2017/daily": {
	id: "2017/daily";
  collection: "daily";
  data: InferEntrySchema<"daily">
};
"2018/daily": {
	id: "2018/daily";
  collection: "daily";
  data: InferEntrySchema<"daily">
};
"2019/daily": {
	id: "2019/daily";
  collection: "daily";
  data: InferEntrySchema<"daily">
};
"2020/daily": {
	id: "2020/daily";
  collection: "daily";
  data: InferEntrySchema<"daily">
};
"2021/daily": {
	id: "2021/daily";
  collection: "daily";
  data: InferEntrySchema<"daily">
};
"2022/daily": {
	id: "2022/daily";
  collection: "daily";
  data: InferEntrySchema<"daily">
};
"2023/daily": {
	id: "2023/daily";
  collection: "daily";
  data: InferEntrySchema<"daily">
};
"2024/daily": {
	id: "2024/daily";
  collection: "daily";
  data: InferEntrySchema<"daily">
};
"2025/daily": {
	id: "2025/daily";
  collection: "daily";
  data: InferEntrySchema<"daily">
};
"2026/daily": {
	id: "2026/daily";
  collection: "daily";
  data: InferEntrySchema<"daily">
};
};
"events": {
"2009/events": {
	id: "2009/events";
  collection: "events";
  data: InferEntrySchema<"events">
};
"2010/events": {
	id: "2010/events";
  collection: "events";
  data: InferEntrySchema<"events">
};
"2011/events": {
	id: "2011/events";
  collection: "events";
  data: InferEntrySchema<"events">
};
"2012/events": {
	id: "2012/events";
  collection: "events";
  data: InferEntrySchema<"events">
};
"2013/events": {
	id: "2013/events";
  collection: "events";
  data: InferEntrySchema<"events">
};
"2014/events": {
	id: "2014/events";
  collection: "events";
  data: InferEntrySchema<"events">
};
"2015/events": {
	id: "2015/events";
  collection: "events";
  data: InferEntrySchema<"events">
};
"2016/events": {
	id: "2016/events";
  collection: "events";
  data: InferEntrySchema<"events">
};
"2017/events": {
	id: "2017/events";
  collection: "events";
  data: InferEntrySchema<"events">
};
"2018/events": {
	id: "2018/events";
  collection: "events";
  data: InferEntrySchema<"events">
};
"2019/events": {
	id: "2019/events";
  collection: "events";
  data: InferEntrySchema<"events">
};
"2020/events": {
	id: "2020/events";
  collection: "events";
  data: InferEntrySchema<"events">
};
"2021/events": {
	id: "2021/events";
  collection: "events";
  data: InferEntrySchema<"events">
};
"2022/events": {
	id: "2022/events";
  collection: "events";
  data: InferEntrySchema<"events">
};
"2023/events": {
	id: "2023/events";
  collection: "events";
  data: InferEntrySchema<"events">
};
"2024/events": {
	id: "2024/events";
  collection: "events";
  data: InferEntrySchema<"events">
};
"2025/events": {
	id: "2025/events";
  collection: "events";
  data: InferEntrySchema<"events">
};
"2026/events": {
	id: "2026/events";
  collection: "events";
  data: InferEntrySchema<"events">
};
};
"fanmeeting": {
"2016/fanmeeting": {
	id: "2016/fanmeeting";
  collection: "fanmeeting";
  data: InferEntrySchema<"fanmeeting">
};
"2017/fanmeeting": {
	id: "2017/fanmeeting";
  collection: "fanmeeting";
  data: InferEntrySchema<"fanmeeting">
};
"2019/fanmeeting": {
	id: "2019/fanmeeting";
  collection: "fanmeeting";
  data: InferEntrySchema<"fanmeeting">
};
"2024/fanmeeting": {
	id: "2024/fanmeeting";
  collection: "fanmeeting";
  data: InferEntrySchema<"fanmeeting">
};
"2025/fanmeeting": {
	id: "2025/fanmeeting";
  collection: "fanmeeting";
  data: InferEntrySchema<"fanmeeting">
};
"2026/fanmeeting": {
	id: "2026/fanmeeting";
  collection: "fanmeeting";
  data: InferEntrySchema<"fanmeeting">
};
};
"magazine": {
"2016/magazine": {
	id: "2016/magazine";
  collection: "magazine";
  data: InferEntrySchema<"magazine">
};
"2017/magazine": {
	id: "2017/magazine";
  collection: "magazine";
  data: InferEntrySchema<"magazine">
};
"2018/magazine": {
	id: "2018/magazine";
  collection: "magazine";
  data: InferEntrySchema<"magazine">
};
"2020/magazine": {
	id: "2020/magazine";
  collection: "magazine";
  data: InferEntrySchema<"magazine">
};
"2021/magazine": {
	id: "2021/magazine";
  collection: "magazine";
  data: InferEntrySchema<"magazine">
};
"2022/magazine": {
	id: "2022/magazine";
  collection: "magazine";
  data: InferEntrySchema<"magazine">
};
"2023/magazine": {
	id: "2023/magazine";
  collection: "magazine";
  data: InferEntrySchema<"magazine">
};
"2024/magazine": {
	id: "2024/magazine";
  collection: "magazine";
  data: InferEntrySchema<"magazine">
};
"2025/magazine": {
	id: "2025/magazine";
  collection: "magazine";
  data: InferEntrySchema<"magazine">
};
"2026/magazine": {
	id: "2026/magazine";
  collection: "magazine";
  data: InferEntrySchema<"magazine">
};
};
"works": {
"tv/2011/works": {
	id: "tv/2011/works";
  collection: "works";
  data: InferEntrySchema<"works">
};
"tv/2012/works": {
	id: "tv/2012/works";
  collection: "works";
  data: InferEntrySchema<"works">
};
"tv/2013/works": {
	id: "tv/2013/works";
  collection: "works";
  data: InferEntrySchema<"works">
};
"tv/2014/works": {
	id: "tv/2014/works";
  collection: "works";
  data: InferEntrySchema<"works">
};
"tv/2016/works": {
	id: "tv/2016/works";
  collection: "works";
  data: InferEntrySchema<"works">
};
"tv/2017/works": {
	id: "tv/2017/works";
  collection: "works";
  data: InferEntrySchema<"works">
};
"tv/2019/works": {
	id: "tv/2019/works";
  collection: "works";
  data: InferEntrySchema<"works">
};
"tv/2020/works": {
	id: "tv/2020/works";
  collection: "works";
  data: InferEntrySchema<"works">
};
"tv/2022/works": {
	id: "tv/2022/works";
  collection: "works";
  data: InferEntrySchema<"works">
};
"tv/2024/works": {
	id: "tv/2024/works";
  collection: "works";
  data: InferEntrySchema<"works">
};
"tv/2026/works": {
	id: "tv/2026/works";
  collection: "works";
  data: InferEntrySchema<"works">
};
"variety/2011/works": {
	id: "variety/2011/works";
  collection: "works";
  data: InferEntrySchema<"works">
};
"variety/2012/works": {
	id: "variety/2012/works";
  collection: "works";
  data: InferEntrySchema<"works">
};
"variety/2013/works": {
	id: "variety/2013/works";
  collection: "works";
  data: InferEntrySchema<"works">
};
"variety/2016/works": {
	id: "variety/2016/works";
  collection: "works";
  data: InferEntrySchema<"works">
};
"variety/2018/works": {
	id: "variety/2018/works";
  collection: "works";
  data: InferEntrySchema<"works">
};
"variety/2024/works": {
	id: "variety/2024/works";
  collection: "works";
  data: InferEntrySchema<"works">
};
"variety/2026/works": {
	id: "variety/2026/works";
  collection: "works";
  data: InferEntrySchema<"works">
};
};

	};

	type AnyEntryMap = ContentEntryMap & DataEntryMap;

	export type ContentConfig = typeof import("./../../src/content/config.js");
}
