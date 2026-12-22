import test from 'node:test';
import assert from 'node:assert/strict';
import {photoInfo,MAX_PHOTO_BYTES,machinePhotoUrl} from '../lib/machine-photo.ts';
const png=()=>new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a7S8AAAAASUVORK5CYII=','base64'));
test('reads PNG dimensions from content, not the uploaded MIME type',()=>assert.deepEqual(photoInfo(png()),{mime:'image/png',width:1,height:1}));
test('rejects executable formats, documents, empty and truncated images',()=>{
 for(const data of [new Uint8Array(),new TextEncoder().encode('<svg onload="alert(1)"/>'),new TextEncoder().encode('%PDF-1.7'),png().slice(0,20)])
  assert.throws(()=>photoInfo(data));
});
test('rejects oversized decoded images before allocating pixel buffers',()=>{
 const bytes=png(),view=new DataView(bytes.buffer);
 view.setUint32(16,12001);assert.throws(()=>photoInfo(bytes),/40 megapíxeles/);
 view.setUint32(16,10000);view.setUint32(20,10000);assert.throws(()=>photoInfo(bytes),/40 megapíxeles/);
});
test('parses JPEG SOF dimensions and rejects malformed marker lengths',()=>{
 const bytes=new Uint8Array([255,216,255,192,0,8,8,0,50,0,100,1,255,217]);
 assert.deepEqual(photoInfo(bytes),{mime:'image/jpeg',width:100,height:50});
 bytes[5]=255;assert.throws(()=>photoInfo(bytes));
});
test('parses extended WEBP dimensions',()=>{
 const bytes=new Uint8Array(30),encoder=new TextEncoder();
 bytes.set(encoder.encode('RIFF'),0);bytes.set(encoder.encode('WEBP'),8);bytes.set(encoder.encode('VP8X'),12);
 bytes[24]=99;bytes[27]=49;
 assert.deepEqual(photoInfo(bytes),{mime:'image/webp',width:100,height:50});
});
test('private photo URLs encode identifiers and respect the Vercel upload limit',()=>{
 assert.equal(machinePhotoUrl('photo/a','company b'),'/api/files/photo%2Fa?company=company%20b');
 assert.equal(MAX_PHOTO_BYTES,4194304);
});
