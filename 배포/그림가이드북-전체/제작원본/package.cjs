const fs=require('fs'),path=require('path'),crypto=require('crypto');
const {accepted}=require('./fixtures.cjs');
const dir=__dirname,out=path.join(dir,'가이드북'),src=path.join(out,'제작원본');
const verified=JSON.parse(fs.readFileSync(path.join(out,'verification.json'),'utf8'));
if(verified.errors.length||verified.chapters.length!==8)throw new Error('Verify the book before packaging');
if(fs.existsSync(src))throw new Error('Package already exists; rebuild and verify before packaging again');
function copy(from,to){fs.mkdirSync(path.dirname(to),{recursive:true});fs.copyFileSync(from,to);}
function write(file,txt){fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,Buffer.from(txt,'utf8'));}
for(const file of ['book-01-04.cjs','book-05-08.cjs','fixtures.cjs','scenarios.cjs','runtime.cjs','capture.cjs','build.cjs','verify.cjs','package.cjs','publisher.template.html','capture-evidence.json','scenario-evidence.json'])copy(path.join(dir,file),path.join(src,file));
copy(path.join(accepted,'article.html'),path.join(src,'accepted-sample','article.html'));
for(const file of ['status.json','shop.json','map.json'])copy(path.join(accepted,'examples',file),path.join(src,'accepted-sample','examples',file));
for(const file of fs.readdirSync(path.join(out,'images'))){
 const local=path.join(dir,'images',file);
 copy(fs.existsSync(local)?local:path.join(accepted,'images',file),fs.existsSync(local)?path.join(src,'images',file):path.join(src,'accepted-sample','images',file));
}
for(const file of fs.readdirSync(path.join(dir,'examples')))copy(path.join(dir,'examples',file),path.join(src,'examples',file));
for(const [from,to] of [['book-overview.png','미리보기-목차.png'],['book-mobile.png','미리보기-모바일.png']])copy(path.join(dir,from),path.join(out,to));
write(path.join(src,'수정-재생성-안내.txt'),[
 '심코어 그림 가이드북 제작 원본','',
 '읽기만 할 때는 이 폴더가 필요 없습니다. 상위 폴더의 index.html을 여세요.','',
 '설명 수정',
 '- book-01-04.cjs, book-05-08.cjs: 48개 항목의 제목·준비물·설정·결과·주의점.',
 '- publisher.template.html: 게시글 HTML을 만드는 로컬 도구.',
 '- build.cjs: 검색 목차, 접기 본문, 8편 게시글, 편별 이미지 업로드 순서를 생성합니다.',
 '- accepted-sample: 사용자가 먼저 확인한 상태창·상점·지도 3개 예제입니다.','',
 '이 PC에서 재생성 (이 폴더를 작업 위치로 사용)',
 '1. node fixtures.cjs','2. node build.cjs','3. node verify.cjs','4. node package.cjs',
 '결과는 이 폴더 안의 가이드북 폴더에 생깁니다. 처음에는 동봉된 이미지를 그대로 사용할 수 있습니다.','',
 '소스에 맞춰 이미지까지 다시 만들기',
 '1. node capture.cjs 01- 02- 03- 04- 05- 06- 07- 08-',
 '2. 위의 build → verify → package 순서로 실행합니다.',
 '- capture는 실제 편집기·렌더러를 Edge에서 실행하고 엔진 예제를 검증합니다.',
 '- 원격 요청과 실제 AI 호출을 막은 모의 Risu 환경입니다. 리수 앱 통합 검증은 별도입니다.',
 '- accepted-sample의 3개 기존 예제는 별도로 갱신해야 합니다. 자동 갱신 대상이 아닙니다.','',
 '환경',
 '- Node.js. 심코어 소스 기본 경로: C:/claude/simcore.',
 '- 다른 소스를 읽으려면 SIMCORE_SOURCE 환경변수를 그 저장소 루트로 지정합니다.',
 '- 현재 runtime.cjs와 verify.cjs의 Playwright 경로: C:/claude/autoqa/node_modules/playwright.',
 '- 브라우저: C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe.',
 '- 다른 PC에서는 위 두 파일의 도구 경로를 설치 위치에 맞춰 바꿉니다.',
 '- 기준 소스는 v1.26.5 / 5349da7입니다. 버전이 바뀌면 함수·버튼·예제·본문을 다시 확인한 뒤 버전 표기도 갱신하세요.',
 '- build.cjs는 이 폴더의 가이드북 출력만 재생성합니다. 기존 출력물을 손으로 고친다면 먼저 별도로 보존하세요.',
 '- 게시·커밋·푸시·플러그인 소스 변경은 이 제작 도구가 수행하지 않습니다.',''
 ].join('\n'));
const manifest=[];
function walk(folder){for(const e of fs.readdirSync(folder,{withFileTypes:true})){const file=path.join(folder,e.name);if(e.isDirectory())walk(file);else manifest.push({file:path.relative(out,file).split(path.sep).join('/'),bytes:fs.statSync(file).size,sha256:crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')});}}
walk(out);write(path.join(out,'파일목록-sha256.json'),JSON.stringify(manifest,null,2)+'\n');
console.log(JSON.stringify({files:manifest.length+1,bytes:manifest.reduce((sum,x)=>sum+x.bytes,0),out}));
