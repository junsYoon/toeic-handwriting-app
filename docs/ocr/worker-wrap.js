// 인식 데이터(eng.traineddata)를 같은 폴더의 eng.json(base64)에서 꺼내 주는 얇은 포장.
// 그 밖의 요청은 그대로 통과시키고, 실제 일은 worker.min.js가 한다.
const realFetch = self.fetch.bind(self);
self.fetch = async (input, init) => {
  const url = String((input && input.url) || input);
  if (/eng\.traineddata(\.gz)?$/.test(url)) {
    const packed = await (await realFetch(new URL('eng.json', self.location.href).href)).json();
    const bin = atob(packed.base64);
    const data = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i);
    return new Response(data, {status: 200});
  }
  return realFetch(input, init);
};
importScripts('worker.min.js');
