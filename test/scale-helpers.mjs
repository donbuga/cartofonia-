import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
export const gzipBytes=value=>gzipSync(value).length;
export const uuid=s=>{const x=createHash('sha256').update(s).digest('hex');return x.slice(0,8)+'-'+x.slice(8,12)+'-4'+x.slice(13,16)+'-a'+x.slice(17,20)+'-'+x.slice(20,32);};
