import type {Album,Artist,AlbumSummary,ArtistSummary,Catalog,CatalogIndex} from '../domain/engine';
export function projectArtist(a:Artist|ArtistSummary):ArtistSummary;
export function projectAlbum(a:Album|AlbumSummary):AlbumSummary;
export function projectCatalog(c:Catalog):CatalogIndex;
export function shardOf(id:string):string;
export function snapshotPath(id:string):string;
export function encodeIndex(catalog:CatalogIndex,covers:Record<string,string>,snapshotId:string):unknown;
export function decodeIndex(wire:unknown):{schemaVersion:2;snapshotId:string;catalog:CatalogIndex;covers:Record<string,string>};
