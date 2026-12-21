export type Platform='spotify'|'youtube'|'youtubeMusic';
export const platformNames:Record<Platform,string>={spotify:'Spotify',youtube:'YouTube',youtubeMusic:'YouTube Music'};
export function searchUrl(platform:Platform,artist:string,title:string,kind:'album'|'track'):string {
 const q=encodeURIComponent([artist.trim(),title.trim(),...(kind==='album'&&platform==='youtube'?['album']:[])].filter(Boolean).join(' '));
 if(platform==='spotify')return 'https://open.spotify.com/search/'+q;
 if(platform==='youtubeMusic')return 'https://music.youtube.com/search?q='+q;
 return 'https://www.youtube.com/results?search_query='+q;
}
