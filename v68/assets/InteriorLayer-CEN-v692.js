import{B as e,C as t,D as n,J as r,K as i,Q as a,S as o,U as s,V as c,W as l,X as u,Z as d,c as f,ct as p,d as m,f as h,h as g,i as _,it as v,lt as y,n as b,nt as x,ot as S,q as C,r as w,s as T,st as E,t as D,tt as O,w as k,x as A}from"./CanvasPool-BdPaUYtA.js";import{At as j,Ct as M,Dt as N,Et as P,Ft as F,M as ee,Mt as te,Nt as I,Ot as ne,Pt as re,St as L,Tt as ie,X as R,_ as ae,_t as oe,bt as z,d as se,dt as ce,f as le,ft as ue,gt as de,h as fe,jt as pe,kt as me,l as he,m as ge,mt as _e,n as ve,pt as ye,ut as be,wt as xe,xt as B,y as Se}from"./fortProps-eRHj5L9O.js";import{t as Ce}from"./canvasUtils-DiiLP5gH.js";import{T as we,d as Te,f as Ee,i as De,p as Oe}from"./RenderTargetSystem-vctKAVji.js";import{a as ke,c as Ae,i as je,l as Me,n as V,o as Ne,r as Pe,s as Fe}from"./CanvasRenderer-DP-7BYDO.js";import{t as Ie}from"./getPo2TextureFromSource-CwbOPFWE.js";import{F as Le,I as Re,O as ze,P as Be,T as Ve,_ as He,b as Ue,l as We,o as Ge,p as Ke,t as qe,y as Je,z as Ye}from"./protocol-DwEJLkNH.js";import{r as Xe}from"./assets-B2qyWm8-.js";import{v as Ze}from"./state-BXW6hSXq.js";function Qe(e,t,n,r,i,a,o,s){let c=o-n,l=s-r,u=i-n,d=a-r,f=e-n,p=t-r,m=c*c+l*l,h=c*u+l*d,g=c*f+l*p,_=u*u+d*d,v=u*f+d*p,y=1/(m*_-h*h),b=(_*g-h*v)*y,x=(m*v-h*g)*y;return b>=0&&x>=0&&b+x<1}var $e=class e extends b{constructor(...t){let n=t[0]??{};n instanceof Float32Array&&(d(a,`use new MeshGeometry({ positions, uvs, indices }) instead`),n={positions:n,uvs:t[1],indices:t[2]}),n={...e.defaultOptions,...n};let r=n.positions||new Float32Array([0,0,1,0,1,1,0,1]),i=n.uvs;i||=n.positions?new Float32Array(r.length):new Float32Array([0,0,1,0,1,1,0,1]);let o=n.indices||new Uint32Array([0,1,2,0,2,3]),s=n.shrinkBuffersToFit,c=new w({data:r,label:`attribute-mesh-positions`,shrinkToFit:s,usage:_.VERTEX|_.COPY_DST}),l=new w({data:i,label:`attribute-mesh-uvs`,shrinkToFit:s,usage:_.VERTEX|_.COPY_DST}),u=new w({data:o,label:`index-mesh-buffer`,shrinkToFit:s,usage:_.INDEX|_.COPY_DST});super({attributes:{aPosition:{buffer:c,format:`float32x2`,stride:8,offset:0},aUV:{buffer:l,format:`float32x2`,stride:8,offset:0}},indexBuffer:u,topology:n.topology}),this.batchMode=`auto`}get positions(){return this.attributes.aPosition.buffer.data}set positions(e){this.attributes.aPosition.buffer.data=e}get uvs(){return this.attributes.aUV.buffer.data}set uvs(e){this.attributes.aUV.buffer.data=e}get indices(){return this.indexBuffer.data}set indices(e){this.indexBuffer.data=e}};$e.defaultOptions={topology:`triangle-list`,shrinkBuffersToFit:!1};var et=$e,tt=class{constructor(){this.batcherName=`default`,this.packAsQuad=!1,this.indexOffset=0,this.attributeOffset=0,this.roundPixels=0,this._batcher=null,this._batch=null,this._textureMatrixUpdateId=-1,this._uvUpdateId=-1}get blendMode(){return this.renderable.groupBlendMode}get topology(){return this._topology||this.geometry.topology}set topology(e){this._topology=e}reset(){this.renderable=null,this.texture=null,this._batcher=null,this._batch=null,this.geometry=null,this._uvUpdateId=-1,this._textureMatrixUpdateId=-1}setTexture(e){this.texture!==e&&(this.texture=e,this._textureMatrixUpdateId=-1)}get uvs(){let e=this.geometry.getBuffer(`aUV`),t=e.data,n=t,r=this.texture.textureMatrix;return r.isSimple||(n=this._transformedUvs,(this._textureMatrixUpdateId!==r._updateID||this._uvUpdateId!==e._updateID)&&((!n||n.length<t.length)&&(n=this._transformedUvs=new Float32Array(t.length)),this._textureMatrixUpdateId=r._updateID,this._uvUpdateId=e._updateID,r.multiplyUvs(t,n))),n}get positions(){return this.geometry.positions}get indices(){return this.geometry.indices}get color(){return this.renderable.groupColorAlpha}get groupTransform(){return this.renderable.groupTransform}get attributeSize(){return this.geometry.positions.length/2}get indexSize(){return this.geometry.indices.length}},nt=class{destroy(){}},rt=class{constructor(e,t){this.localUniforms=new h({uTransformMatrix:{value:new v,type:`mat3x3<f32>`},uColor:{value:new Float32Array([1,1,1,1]),type:`vec4<f32>`},uRound:{value:0,type:`f32`}}),this.localUniformsBindGroup=new m({0:this.localUniforms}),this.renderer=e,this._adaptor=t,this._adaptor.init()}validateRenderable(e){let t=this._getMeshData(e),n=t.batched,r=e.batched;if(t.batched=r,n!==r)return!0;if(r){let n=e._geometry;if(n.indices.length!==t.indexSize||n.positions.length!==t.vertexSize)return t.indexSize=n.indices.length,t.vertexSize=n.positions.length,!0;let r=this._getBatchableMesh(e);return r.texture.uid!==e._texture.uid&&(r._textureMatrixUpdateId=-1),!r._batcher.checkAndUpdateTexture(r,e._texture)}return!1}addRenderable(e,t){let n=this.renderer.renderPipes.batch,r=this._getMeshData(e);if(e.didViewUpdate&&(r.indexSize=e._geometry.indices?.length,r.vertexSize=e._geometry.positions?.length),r.batched){let r=this._getBatchableMesh(e);r.setTexture(e._texture),r.geometry=e._geometry,n.addToBatch(r,t)}else n.break(t),t.add(e)}updateRenderable(e){if(e.batched){let t=this._getBatchableMesh(e);t.setTexture(e._texture),t.geometry=e._geometry,t._batcher.updateElement(t)}}execute(e){if(!e.isRenderable)return;e.state.blend&&(e.state.blendMode=we(e.groupBlendMode,e.texture._source));let t=this.localUniforms;t.uniforms.uTransformMatrix=e.groupTransform,t.uniforms.uRound=this.renderer._roundPixels|e._roundPixels,t.update(),Ee(e.groupColorAlpha,t.uniforms.uColor,0),this._adaptor.execute(this,e)}_getMeshData(e){var t,n;return(t=e._gpuData)[n=this.renderer.uid]||(t[n]=new nt),e._gpuData[this.renderer.uid].meshData||this._initMeshData(e)}_initMeshData(e){return e._gpuData[this.renderer.uid].meshData={batched:e.batched,indexSize:0,vertexSize:0},e._gpuData[this.renderer.uid].meshData}_getBatchableMesh(e){var t,n;return(t=e._gpuData)[n=this.renderer.uid]||(t[n]=new nt),e._gpuData[this.renderer.uid].batchableMesh||this._initBatchableMesh(e)}_initBatchableMesh(e){let t=new tt;return t.renderable=e,t.setTexture(e._texture),t.transform=e.groupTransform,t.roundPixels=this.renderer._roundPixels|e._roundPixels,e._gpuData[this.renderer.uid].batchableMesh=t,t}destroy(){this.localUniforms=null,this.localUniformsBindGroup=null,this._adaptor.destroy(),this._adaptor=null,this.renderer=null}};rt.extension={type:[p.WebGLPipes,p.WebGPUPipes],name:`mesh`},y.add(rt);var it=class extends t{constructor(...e){let t=e[0];t instanceof b&&(d(a,`Mesh: use new Mesh({ geometry, shader }) instead`),t={geometry:t,shader:e[1]},e[3]&&(d(a,`Mesh: drawMode argument has been removed, use geometry.topology instead`),t.geometry.topology=e[3]));let{geometry:n,shader:r,texture:i,roundPixels:o,state:s,...c}=t;super({label:`Mesh`,...c}),this.renderPipeId=`mesh`,this._shader=null,this.allowChildren=!1,this.shader=r??null,this.texture=i??r?.texture??l.WHITE,this.state=s??T.for2d(),this._geometry=n,this._geometry.on(`update`,this.onViewUpdate,this),this.roundPixels=o??!1}get material(){return d(a,`mesh.material property has been removed, use mesh.shader instead`),this._shader}set shader(e){this._shader!==e&&(this._shader=e,this.onViewUpdate())}get shader(){return this._shader}set geometry(e){this._geometry!==e&&(this._geometry?.off(`update`,this.onViewUpdate,this),e.on(`update`,this.onViewUpdate,this),this._geometry=e,this.onViewUpdate())}get geometry(){return this._geometry}set texture(e){e||=l.EMPTY;let t=this._texture;t!==e&&(t&&t.dynamic&&t.off(`update`,this.onViewUpdate,this),e.dynamic&&e.on(`update`,this.onViewUpdate,this),this.shader&&(this.shader.texture=e),this._texture=e,this.onViewUpdate())}get texture(){return this._texture}get batched(){return this._shader||this.state.data&12?!1:this._geometry instanceof et?this._geometry.batchMode===`auto`?this._geometry.positions.length/2<=100:this._geometry.batchMode===`batch`:!1}get bounds(){return this._geometry.bounds}updateBounds(){this._bounds=this._geometry.bounds}containsPoint(e){let{x:t,y:n}=e;if(!this.bounds.containsPoint(t,n))return!1;let r=this.geometry.getBuffer(`aPosition`).data,i=this.geometry.topology===`triangle-strip`?3:1;if(this.geometry.getIndex()){let e=this.geometry.getIndex().data,a=e.length;for(let o=0;o+2<a;o+=i){let i=e[o]*2,a=e[o+1]*2,s=e[o+2]*2;if(Qe(t,n,r[i],r[i+1],r[a],r[a+1],r[s],r[s+1]))return!0}}else{let e=r.length/2;for(let a=0;a+2<e;a+=i){let e=a*2,i=(a+1)*2,o=(a+2)*2;if(Qe(t,n,r[e],r[e+1],r[i],r[i+1],r[o],r[o+1]))return!0}}return!1}destroy(e){if(super.destroy(e),typeof e==`boolean`?e:e?.texture){let t=typeof e==`boolean`?e:e?.textureSource;this._texture.destroy(t)}this._geometry?.off(`update`,this.onViewUpdate,this),this._texture=null,this._geometry=null,this._shader=null}},at=class extends t{constructor(e,t){let{text:n,resolution:r,style:i,anchor:a,width:o,height:s,roundPixels:c,...l}=e;super({...l}),this.batched=!0,this._resolution=null,this._autoResolution=!0,this._didTextUpdate=!0,this._styleClass=t,this.text=n??``,this.style=i,this.resolution=r??null,this.allowChildren=!1,this._anchor=new E({_onUpdate:()=>{this.onViewUpdate()}}),a&&(this.anchor=a),this.roundPixels=c??!1,o!==void 0&&(this.width=o),s!==void 0&&(this.height=s)}get anchor(){return this._anchor}set anchor(e){typeof e==`number`?this._anchor.set(e):this._anchor.copyFrom(e)}set text(e){e=e.toString(),this._text!==e&&(this._text=e,this.onViewUpdate())}get text(){return this._text}set resolution(e){this._autoResolution=e===null,this._resolution=e,this.onViewUpdate()}get resolution(){return this._resolution}get style(){return this._style}set style(e){e||={},this._style?.off(`update`,this.onViewUpdate,this),this._style=e instanceof this._styleClass?e:new this._styleClass(e),this._style.on(`update`,this.onViewUpdate,this),this.onViewUpdate()}get width(){return Math.abs(this.scale.x)*this.bounds.width}set width(e){this._setWidth(e,this.bounds.width)}get height(){return Math.abs(this.scale.y)*this.bounds.height}set height(e){this._setHeight(e,this.bounds.height)}getSize(e){return e||={},e.width=Math.abs(this.scale.x)*this.bounds.width,e.height=Math.abs(this.scale.y)*this.bounds.height,e}setSize(e,t){typeof e==`object`?(t=e.height??e.width,e=e.width):t??=e,e!==void 0&&this._setWidth(e,this.bounds.width),t!==void 0&&this._setHeight(t,this.bounds.height)}containsPoint(e){let t=this.bounds.width,n=this.bounds.height,r=-t*this.anchor.x,i=0;return e.x>=r&&e.x<=r+t&&(i=-n*this.anchor.y,e.y>=i&&e.y<=i+n)}onViewUpdate(){this.didViewUpdate||(this._didTextUpdate=!0),super.onViewUpdate()}destroy(e=!1){this._style?.off(`update`,this.onViewUpdate,this),super.destroy(e),this.owner=null,this._bounds=null,this._anchor=null,(typeof e==`boolean`?e:e?.style)&&this._style.destroy(e),this._style=null,this._text=null}get styleKey(){return`${this._text}:${this._style.styleKey}:${this._resolution}`}};function ot(e,t){let n=e[0]??{};return(typeof n==`string`||e[1])&&(d(a,`use new ${t}({ text: "hi!", style }) instead`),n={text:n,style:e[1]}),n}var st=null,ct=null;function lt(e,t){st||(st=A.get().createCanvas(256,128),ct=st.getContext(`2d`,{willReadFrequently:!0}),ct.globalCompositeOperation=`copy`,ct.globalAlpha=1),(st.width<e||st.height<t)&&(st.width=u(e),st.height=u(t))}function ut(e,t,n){for(let r=0,i=4*n*t;r<t;++r,i+=4)if(e[i+3]!==0)return!1;return!0}function dt(e,t,n,r,i){let a=4*t;for(let t=r,o=r*a+4*n;t<=i;++t,o+=a)if(e[o+3]!==0)return!1;return!0}function ft(...e){let t=e[0];t.canvas||(t={canvas:e[0],resolution:e[1]});let{canvas:n}=t,r=Math.min(t.resolution??1,1),i=t.width??n.width,a=t.height??n.height,o=t.output;if(lt(i,a),!ct)throw TypeError(`Failed to get canvas 2D context`);ct.drawImage(n,0,0,i,a,0,0,i*r,a*r);let s=ct.getImageData(0,0,i,a).data,c=0,l=0,u=i-1,d=a-1;for(;l<a&&ut(s,i,l);)++l;if(l===a)return x.EMPTY;for(;ut(s,i,d);)--d;for(;dt(s,i,c,l,d);)++c;for(;dt(s,i,u,l,d);)--u;return++u,++d,ct.globalCompositeOperation=`source-over`,ct.strokeRect(c,l,u-c,d-l),ct.globalCompositeOperation=`copy`,o??=new x,o.set(c/r,l/r,(u-c)/r,(d-l)/r),o}var pt=class{constructor(e=0,t=0,n=!1){this.first=null,this.items=Object.create(null),this.last=null,this.max=e,this.resetTtl=n,this.size=0,this.ttl=t}clear(){return this.first=null,this.items=Object.create(null),this.last=null,this.size=0,this}delete(e){if(this.has(e)){let t=this.items[e];delete this.items[e],this.size--,t.prev!==null&&(t.prev.next=t.next),t.next!==null&&(t.next.prev=t.prev),this.first===t&&(this.first=t.next),this.last===t&&(this.last=t.prev)}return this}entries(e=this.keys()){let t=Array(e.length);for(let n=0;n<e.length;n++){let r=e[n];t[n]=[r,this.get(r)]}return t}evict(e=!1){if(e||this.size>0){let e=this.first;delete this.items[e.key],--this.size===0?(this.first=null,this.last=null):(this.first=e.next,this.first.prev=null)}return this}expiresAt(e){let t;return this.has(e)&&(t=this.items[e].expiry),t}get(e){let t=this.items[e];if(t!==void 0){if(this.ttl>0&&t.expiry<=Date.now()){this.delete(e);return}return this.moveToEnd(t),t.value}}has(e){return e in this.items}moveToEnd(e){this.last!==e&&(e.prev!==null&&(e.prev.next=e.next),e.next!==null&&(e.next.prev=e.prev),this.first===e&&(this.first=e.next),e.prev=this.last,e.next=null,this.last!==null&&(this.last.next=e),this.last=e,this.first===null&&(this.first=e))}keys(){let e=Array(this.size),t=this.first,n=0;for(;t!==null;)e[n++]=t.key,t=t.next;return e}setWithEvicted(e,t,n=this.resetTtl){let r=null;if(this.has(e))this.set(e,t,!0,n);else{this.max>0&&this.size===this.max&&(r={...this.first},this.evict(!0));let n=this.items[e]={expiry:this.ttl>0?Date.now()+this.ttl:this.ttl,key:e,prev:this.last,next:null,value:t};++this.size===1?this.first=n:this.last.next=n,this.last=n}return r}set(e,t,n=!1,r=this.resetTtl){let i=this.items[e];return n||i!==void 0?(i.value=t,n===!1&&r&&(i.expiry=this.ttl>0?Date.now()+this.ttl:this.ttl),this.moveToEnd(i)):(this.max>0&&this.size===this.max&&this.evict(!0),i=this.items[e]={expiry:this.ttl>0?Date.now()+this.ttl:this.ttl,key:e,prev:this.last,next:null,value:t},++this.size===1?this.first=i:this.last.next=i,this.last=i),this}values(e=this.keys()){let t=Array(e.length);for(let n=0;n<e.length;n++)t[n]=this.get(e[n]);return t}};function mt(e=1e3,t=0,n=!1){if(isNaN(e)||e<0)throw TypeError(`Invalid max value`);if(isNaN(t)||t<0)throw TypeError(`Invalid ttl value`);if(typeof n!=`boolean`)throw TypeError(`Invalid resetTtl value`);return new pt(e,t,n)}function ht(e){return!!e.tagStyles&&Object.keys(e.tagStyles).length>0}function gt(e){return e.includes(`<`)}function _t(e,t){return e.clone().assign(t)}function vt(e,t){let n=[],r=t.tagStyles;if(!ht(t)||!gt(e))return n.push({text:e,style:t}),n;let i=[t],a=[],o=``,s=0;for(;s<e.length;){let t=e[s];if(t===`<`){let c=e.indexOf(`>`,s);if(c===-1){o+=t,s++;continue}let l=e.indexOf(`<`,s+1);if(l!==-1&&l<c){o+=t,s++;continue}let u=e.slice(s+1,c);if(u.startsWith(`/`)){let t=u.slice(1).trim();if(a.length>0&&a[a.length-1]===t){o.length>0&&(n.push({text:o,style:i[i.length-1]}),o=``),i.pop(),a.pop(),s=c+1;continue}o+=e.slice(s,c+1),s=c+1;continue}{let t=u.trim();if(r[t]){o.length>0&&(n.push({text:o,style:i[i.length-1]}),o=``);let e=i[i.length-1],l=_t(e,r[t]);i.push(l),a.push(t),s=c+1;continue}o+=e.slice(s,c+1),s=c+1;continue}}o+=t,s++}return o.length>0&&n.push({text:o,style:i[i.length-1]}),n}var yt=new Set([10,13]),bt=new Set([9,32,8192,8193,8194,8195,8196,8197,8198,8200,8201,8202,8287,12288]),xt=new Set([45,8208,8211,8212,173]),St=/(\r\n|\r|\n)/,Ct=/(?:\r\n|\r|\n)/;function wt(e){return typeof e==`string`&&yt.has(e.charCodeAt(0))}function Tt(e,t){return typeof e==`string`&&bt.has(e.charCodeAt(0))}function Et(e){return typeof e==`string`&&xt.has(e.charCodeAt(0))}function Dt(e){return e===`normal`||e===`pre-line`}function Ot(e){return e===`normal`}function kt(e){if(typeof e!=`string`)return``;let t=e.length-1;for(;t>=0&&Tt(e[t]);)t--;return t<e.length-1?e.slice(0,t+1):e}function At(e){let t=[],n=[];if(typeof e!=`string`)return t;for(let r=0;r<e.length;r++){let i=e[r],a=e[r+1];if(Tt(i,a)||wt(i)){n.length>0&&(t.push(n.join(``)),n.length=0),i===`\r`&&a===`
`?(t.push(`\r
`),r++):t.push(i);continue}n.push(i),Et(i)&&a&&!Tt(a)&&!wt(a)&&(t.push(n.join(``)),n.length=0)}return n.length>0&&t.push(n.join(``)),t}function jt(e,t,n,r){let i=n(e),a=[];for(let n=0;n<i.length;n++){let o=i[n],s=o,c=1;for(;i[n+c];){let a=i[n+c];if(!r(s,a,e,n,t))o+=a,s=a,c++;else break}n+=c-1,a.push(o)}return a}var Mt=/\r\n|\r|\n/g;function Nt(e,t,n,r,i,a,o,s,c){let l=vt(e,t);if(Ot(t.whiteSpace))for(let e=0;e<l.length;e++){let t=l[e];l[e]={text:t.text.replace(Mt,` `),style:t.style}}let u=[],d=[];for(let e of l){let t=e.text.split(St);for(let n=0;n<t.length;n++){let r=t[n];r===`\r
`||r===`\r`||r===`
`?(u.push(d),d=[]):r.length>0&&d.push({text:r,style:e.style})}}(d.length>0||u.length===0)&&u.push(d);let f=n?Pt(u,t,r,a,s,c):u,p=[],m=[],h=[],g=[],_=[],v=0,y=t._fontString,b=o(y);b.fontSize===0&&(b.fontSize=t.fontSize,b.ascent=t.fontSize);let x=``,S=!!t.dropShadow,C=t._stroke?.width||0;for(let e of f){let n=0,a=b.ascent,s=b.descent,c=``;for(let t of e){let e=t.style._fontString,l=o(e);e!==x&&(r.font=e,x=e);let u=i(t.text,t.style.letterSpacing,r);n+=u,a=Math.max(a,l.ascent),s=Math.max(s,l.descent),c+=t.text;let d=t.style._stroke?.width||0;d>C&&(C=d),!S&&t.style.dropShadow&&(S=!0)}e.length===0&&(a=b.ascent,s=b.descent),p.push(n),m.push(a),h.push(s),_.push(c);let l=t.lineHeight||a+s;g.push(l+t.leading),v=Math.max(v,n)}let w=C,T=v+w+(t.dropShadow?t.dropShadow.distance:0),E=0;for(let e=0;e<g.length;e++)E+=g[e];return E=Math.max(E,g[0]+w),{width:T,height:E+(t.dropShadow?t.dropShadow.distance:0),lines:_,lineWidths:p,lineHeight:(t.lineHeight||b.fontSize)+t.leading,maxLineWidth:v,fontProperties:b,runsByLine:f,lineAscents:m,lineDescents:h,lineHeights:g,hasDropShadow:S}}function Pt(e,t,n,r,i,a){let{letterSpacing:o,whiteSpace:s,wordWrapWidth:c,breakWords:l}=t,u=Dt(s),d=c+o,f={},p=``,m=(e,t)=>{let i=`${e}|${t.styleKey}`,a=f[i];if(a===void 0){let o=t._fontString;o!==p&&(n.font=o,p=o),a=r(e,t.letterSpacing,n)+t.letterSpacing,f[i]=a}return a},h=[];for(let t of e){let e=Ft(t),n=h.length,r=t=>{let n=0,r=t;do{let{token:t,style:i}=e[r];n+=m(t,i),r++}while(r<e.length&&e[r].continuesFromPrevious);return n},o=t=>{let n=[],r=t;do n.push({token:e[r].token,style:e[r].style}),r++;while(r<e.length&&e[r].continuesFromPrevious);return n},s=[],c=0,f=!u,p=null,g=()=>{p&&p.text.length>0&&s.push(p),p=null},_=()=>{if(g(),s.length>0){let e=s[s.length-1];e.text=kt(e.text),e.text.length===0&&s.pop()}h.push(s),s=[],c=0,f=!1};for(let t=0;t<e.length;t++){let{token:n,style:v,continuesFromPrevious:y}=e[t],b=m(n,v);if(u){let e=Tt(n),t=p?.text[p.text.length-1]??s[s.length-1]?.text.slice(-1)??``,r=t?Tt(t):!1;if(e&&r)continue}let x=!y,S=x?r(t):b;if(S>d&&x){if(c>0&&_(),l){let e=o(t);for(let t=0;t<e.length;t++){let n=e[t].token,r=e[t].style,o=jt(n,l,a,i);for(let e of o){let t=m(e,r);t+c>d&&_(),!p||p.style!==r?(g(),p={text:e,style:r}):p.text+=e,c+=t}}t+=e.length-1}else{let e=o(t);g(),h.push(e.map(e=>({text:e.token,style:e.style}))),f=!1,t+=e.length-1}}else if(S+c>d&&x){if(Tt(n)){f=!1;continue}_(),p={text:n,style:v},c=b}else if(y&&!l)!p||p.style!==v?(g(),p={text:n,style:v}):p.text+=n,c+=b;else{let e=Tt(n);if(c===0&&e&&!f)continue;!p||p.style!==v?(g(),p={text:n,style:v}):p.text+=n,c+=b}}if(g(),s.length>0){let e=s[s.length-1];e.text=kt(e.text),e.text.length===0&&s.pop()}(s.length>0||h.length===n)&&h.push(s)}return h}function Ft(e){let t=[],n=!1;for(let r of e){let e=At(r.text),i=!0;for(let a of e){let e=Tt(a)||wt(a),o=i&&n&&!e;t.push({token:a,style:r.style,continuesFromPrevious:o}),n=!e,i=!1}}return t}var It={willReadFrequently:!0};function Lt(e,t,n,r,i){let a=n[e];return typeof a!=`number`&&(a=i(e,t,r)+t,n[e]=a),a}function Rt(e,t,n,r,i,a,o){let s=n.getContext(`2d`,It);s.font=t._fontString;let c=0,l=``,u=[],d=Object.create(null),{letterSpacing:f,whiteSpace:p}=t,m=Dt(p),h=Ot(p),g=!m,_=t.wordWrapWidth+f,v=At(e);for(let e=0;e<v.length;e++){let n=v[e];if(wt(n)){if(!h){u.push(kt(l)),g=!m,l=``,c=0;continue}n=` `}if(m){let e=Tt(n),t=Tt(l[l.length-1]);if(e&&t)continue}let p=Lt(n,f,d,s,r);if(p>_){if(l!==``&&(u.push(kt(l)),l=``,c=0),i(n,t.breakWords)){let e=jt(n,t.breakWords,o,a);for(let t of e){let e=Lt(t,f,d,s,r);e+c>_&&(u.push(kt(l)),g=!1,l=``,c=0),l+=t,c+=e}}else l.length>0&&(u.push(kt(l)),l=``,c=0),u.push(kt(n)),g=!1,l=``,c=0}else p+c>_&&(g=!1,u.push(kt(l)),l=``,c=0),(l.length>0||!Tt(n)||g)&&(l+=n,c+=p)}let y=kt(l);return y.length>0&&u.push(y),u.join(`
`)}var zt={willReadFrequently:!0},Bt=class e{static get experimentalLetterSpacingSupported(){let t=e._experimentalLetterSpacingSupported;if(t===void 0){let n=A.get().getCanvasRenderingContext2D().prototype;t=e._experimentalLetterSpacingSupported=`letterSpacing`in n||`textLetterSpacing`in n}return t}constructor(e,t,n,r,i,a,o,s,c,l){this.text=e,this.style=t,this.width=n,this.height=r,this.lines=i,this.lineWidths=a,this.lineHeight=o,this.maxLineWidth=s,this.fontProperties=c,l&&(this.runsByLine=l.runsByLine,this.lineAscents=l.lineAscents,this.lineDescents=l.lineDescents,this.lineHeights=l.lineHeights,this.hasDropShadow=l.hasDropShadow)}static measureText(t=` `,n,r=e._canvas,i=n.wordWrap){let a=`${t}-${n.styleKey}-wordWrap-${i}`;if(e._measurementCache.has(a))return e._measurementCache.get(a);if(ht(n)&&gt(t)){let r=Nt(t,n,i,e._context,e._measureText,e._measureTextAdvance,e.measureFont,e.canBreakChars,e.wordWrapSplit),o=new e(t,n,r.width,r.height,r.lines,r.lineWidths,r.lineHeight,r.maxLineWidth,r.fontProperties,{runsByLine:r.runsByLine,lineAscents:r.lineAscents,lineDescents:r.lineDescents,lineHeights:r.lineHeights,hasDropShadow:r.hasDropShadow});return e._measurementCache.set(a,o),o}let o=n._fontString,s=e.measureFont(o);s.fontSize===0&&(s.fontSize=n.fontSize,s.ascent=n.fontSize,s.descent=0);let c=e._context;c.font=o;let l=(i?e._wordWrap(t,n,r):t).split(Ct),u=Array(l.length),d=0;for(let t=0;t<l.length;t++){let r=e._measureText(l[t],n.letterSpacing,c);u[t]=r,d=Math.max(d,r)}let f=n._stroke?.width??0,p=n.lineHeight||s.fontSize,m=e._adjustWidthForStyle(d,n),h=Math.max(p,s.fontSize+f)+(l.length-1)*(p+n.leading),g=e._adjustHeightForStyle(h,n),_=new e(t,n,m,g,l,u,p+n.leading,d,s);return e._measurementCache.set(a,_),_}static _adjustWidthForStyle(e,t){let n=e+(t._stroke?.width||0);return t.dropShadow&&(n+=t.dropShadow.distance),n}static _adjustHeightForStyle(e,t){let n=e;return t.dropShadow&&(n+=t.dropShadow.distance),n}static _measureText(t,n,r){let{metricWidth:i,metrics:a,letterSpacingVal:o}=e._measureTextCore(t,n,r),s=-(a.actualBoundingBoxLeft??0),c=(a.actualBoundingBoxRight??0)-s;return a.width>0&&(c+=o),Math.max(i,c)}static _measureTextAdvance(t,n,r){return e._measureTextCore(t,n,r).metricWidth}static _measureTextCore(t,n,r){let i=!1;e.experimentalLetterSpacingSupported&&(e.experimentalLetterSpacing?(r.letterSpacing=`${n}px`,r.textLetterSpacing=`${n}px`,i=!0):(r.letterSpacing=`0px`,r.textLetterSpacing=`0px`));let a=r.measureText(t),o=a.width,s=0;return o>0&&(s=i?-n:(e.graphemeSegmenter(t).length-1)*n,o+=s),{metricWidth:o,metrics:a,letterSpacingVal:s}}static _wordWrap(t,n,r=e._canvas){return Rt(t,n,r,e._measureTextAdvance,e.canBreakWords,e.canBreakChars,e.wordWrapSplit)}static isBreakingSpace(e,t){return Tt(e,t)}static canBreakWords(e,t){return t}static canBreakChars(e,t,n,r,i){return!0}static wordWrapSplit(t){return e.graphemeSegmenter(t)}static measureFont(t){if(e._fonts[t])return e._fonts[t];let n=e._context;n.font=t;let r=n.measureText(e.METRICS_STRING+e.BASELINE_SYMBOL),i=r.actualBoundingBoxAscent??0,a=r.actualBoundingBoxDescent??0,o={ascent:i,descent:a,fontSize:i+a};return e._fonts[t]=o,o}static clearMetrics(t=``){t?delete e._fonts[t]:e._fonts={}}static get _canvas(){if(!e.__canvas){let t;try{let n=new OffscreenCanvas(0,0);if(n.getContext(`2d`,zt)?.measureText)return e.__canvas=n,n;t=A.get().createCanvas()}catch{t=A.get().createCanvas()}t.width=t.height=10,e.__canvas=t}return e.__canvas}static get _context(){return e.__context||=e._canvas.getContext(`2d`,zt),e.__context}};Bt.METRICS_STRING=`|ÉqÅ`,Bt.BASELINE_SYMBOL=`M`,Bt.BASELINE_MULTIPLIER=1.4,Bt.HEIGHT_MULTIPLIER=2,Bt.graphemeSegmenter=(()=>{if(typeof Intl?.Segmenter==`function`){let e=new Intl.Segmenter;return t=>{let n=e.segment(t),r=[],i=0;for(let e of n)r[i++]=e.segment;return r}}return e=>[...e]})(),Bt.experimentalLetterSpacing=!1,Bt._fonts={},Bt._measurementCache=mt(1e3);var Vt=Bt,Ht=[`serif`,`sans-serif`,`monospace`,`cursive`,`fantasy`,`system-ui`];function Ut(e){let t=typeof e.fontSize==`number`?`${e.fontSize}px`:e.fontSize,n=e.fontFamily;Array.isArray(e.fontFamily)||(n=e.fontFamily.split(`,`));for(let e=n.length-1;e>=0;e--){let t=n[e].trim();!/([\"\'])[^\'\"]+\1/.test(t)&&!Ht.includes(t)&&(t=`"${t}"`),n[e]=t}return`${e.fontStyle} ${e.fontVariant} ${e.fontWeight} ${t} ${n.join(`,`)}`}var Wt=1e5;function Gt(t,n,r,i=0,a=0,o=0){if(t.texture===l.WHITE&&!t.fill)return c.shared.setValue(t.color).setAlpha(t.alpha??1).toHexa();if(!t.fill){let e=n.createPattern(t.texture.source.resource,`repeat`),r=t.matrix.copyTo(v.shared);return r.scale(t.texture.source.pixelWidth,t.texture.source.pixelHeight),e.setTransform(r),e}if(t.fill instanceof Ne){let e=t.fill,r=n.createPattern(e.texture.source.resource,`repeat`);return Ce.applyPatternTransform(r,e.transform,!1),r}if(t.fill instanceof Fe){let e=t.fill,s=e.type===`linear`,l=e.textureSpace===`local`,u=1,d=1;l&&r&&(u=r.width+i,d=r.height+i);let f,p=!1;if(s){let{start:t,end:r}=e;f=n.createLinearGradient(t.x*u+a,t.y*d+o,r.x*u+a,r.y*d+o),p=Math.abs(r.x-t.x)<Math.abs((r.y-t.y)*.1)}else{let{center:t,innerRadius:r,outerCenter:i,outerRadius:s}=e;f=n.createRadialGradient(t.x*u+a,t.y*d+o,r*u,i.x*u+a,i.y*d+o,s*u)}if(p&&l&&r){let t=r.lineHeight/d;for(let n=0;n<r.lines.length;n++){let a=(n*r.lineHeight+i/2)/d;e.colorStops.forEach(e=>{let n=a+e.offset*t;n=Math.max(0,Math.min(1,n)),f.addColorStop(Math.floor(n*Wt)/Wt,c.shared.setValue(e.color).toHex())})}}else e.colorStops.forEach(e=>{f.addColorStop(e.offset,c.shared.setValue(e.color).toHex())});return f}return e(`FillStyle not recognised`,t),`red`}var Kt=new x;function qt(e){let t=0;for(let n=0;n<e.length;n++)e.charCodeAt(n)===32&&t++;return t}var Jt=new class{getCanvasAndContext(e){let{text:t,style:n,resolution:r=1}=e,i=n._getFinalPadding(),a=Vt.measureText(t||` `,n),o=Math.ceil(Math.ceil(Math.max(1,a.width)+i*2)*r),s=Math.ceil(Math.ceil(Math.max(1,a.height)+i*2)*r),c=D.getOptimalCanvasAndContext(o,s);return this._renderTextToCanvas(n,i,r,c,a),{canvasAndContext:c,frame:n.trim?ft({canvas:c.canvas,width:o,height:s,resolution:1,output:Kt}):Kt.set(0,0,o,s)}}returnCanvasAndContext(e){D.returnCanvasAndContext(e)}_renderTextToCanvas(e,t,n,r,i){if(i.runsByLine&&i.runsByLine.length>0){this._renderTaggedTextToCanvas(i,e,t,n,r);return}let{canvas:a,context:o}=r,s=Ut(e),c=i.lines,l=i.lineHeight,u=i.lineWidths,d=i.maxLineWidth,f=i.fontProperties,p=a.height;if(o.resetTransform(),o.scale(n,n),o.textBaseline=e.textBaseline,e._stroke?.width){let t=e._stroke;o.lineWidth=t.width,o.miterLimit=t.miterLimit,o.lineJoin=t.join,o.lineCap=t.cap}o.font=s;let m,h,g=e.dropShadow?2:1,_=(e._stroke?.width??0)/2,v=(l-f.fontSize)/2;l-f.fontSize<0&&(v=0);for(let a=0;a<g;++a){let s=e.dropShadow&&a===0,g=s?Math.ceil(Math.max(1,p)+t*2):0,y=g*n;if(s)this._setupDropShadow(o,e,n,y);else{let n=e._gradientBounds,r=e._gradientOffset;if(n){let a={width:n.width,height:n.height,lineHeight:n.height,lines:i.lines};this._setFillAndStrokeStyles(o,e,a,t,_,r?.x??0,r?.y??0)}else r?this._setFillAndStrokeStyles(o,e,i,t,_,r.x,r.y):this._setFillAndStrokeStyles(o,e,i,t,_);o.shadowColor=`rgba(0,0,0,0)`}for(let n=0;n<c.length;n++){m=_,h=_+n*l+f.ascent+v,m+=this._getAlignmentOffset(u[n],d,e.align);let i=0;if(e.align===`justify`&&e.wordWrap&&n<c.length-1){let e=qt(c[n]);e>0&&(i=(d-u[n])/e)}e._stroke?.width&&this._drawLetterSpacing(c[n],e,r,m+t,h+t-g,!0,i),e._fill!==void 0&&this._drawLetterSpacing(c[n],e,r,m+t,h+t-g,!1,i)}}}_renderTaggedTextToCanvas(e,t,n,r,i){let{canvas:a,context:o}=i,{runsByLine:s,lineWidths:c,maxLineWidth:l,lineAscents:u,lineHeights:d,hasDropShadow:f}=e,p=a.height;o.resetTransform(),o.scale(r,r),o.textBaseline=t.textBaseline;let m=f?2:1,h=t._stroke?.width??0;for(let e of s)for(let t of e){let e=t.style._stroke?.width??0;e>h&&(h=e)}let g=h/2,_=[];for(let e=0;e<s.length;e++){let t=s[e],n=[];for(let e of t){let t=Ut(e.style);o.font=t,n.push({width:Vt._measureText(e.text,e.style.letterSpacing,o),font:t})}_.push(n)}for(let e=0;e<m;++e){let a=f&&e===0,m=a?Math.ceil(Math.max(1,p)+n*2):0,h=m*r;a||(o.shadowColor=`rgba(0,0,0,0)`);let v=g;for(let e=0;e<s.length;e++){let f=s[e],p=c[e],y=u[e],b=d[e],x=_[e],S=g;S+=this._getAlignmentOffset(p,l,t.align);let C=0;if(t.align===`justify`&&t.wordWrap&&e<s.length-1){let e=0;for(let t of f)e+=qt(t.text);e>0&&(C=(l-p)/e)}let w=v+y,T=S+n;for(let e=0;e<f.length;e++){let t=f[e],{width:s,font:c}=x[e];if(o.font=c,o.textBaseline=t.style.textBaseline,t.style._stroke?.width){let e=t.style._stroke;if(o.lineWidth=e.width,o.miterLimit=e.miterLimit,o.lineJoin=e.join,o.lineCap=e.cap,a){if(t.style.dropShadow)this._setupDropShadow(o,t.style,r,h);else{let e=qt(t.text);T+=s+e*C;continue}}else{let r=Vt.measureFont(c),i=t.style.lineHeight||r.fontSize;o.strokeStyle=Gt(e,o,{width:s,height:i,lineHeight:i,lines:[t.text]},n*2,T-n,v)}this._drawLetterSpacing(t.text,t.style,i,T,w+n-m,!0,C)}let l=qt(t.text);T+=s+l*C}T=S+n;for(let e=0;e<f.length;e++){let t=f[e],{width:s,font:c}=x[e];if(o.font=c,o.textBaseline=t.style.textBaseline,t.style._fill!==void 0){if(a){if(t.style.dropShadow)this._setupDropShadow(o,t.style,r,h);else{let e=qt(t.text);T+=s+e*C;continue}}else{let e=Vt.measureFont(c),r=t.style.lineHeight||e.fontSize,i={width:s,height:r,lineHeight:r,lines:[t.text]};o.fillStyle=Gt(t.style._fill,o,i,n*2,T-n,v)}this._drawLetterSpacing(t.text,t.style,i,T,w+n-m,!1,C)}let l=qt(t.text);T+=s+l*C}v+=b}}}_setFillAndStrokeStyles(e,t,n,r,i,a=0,o=0){if(e.fillStyle=t._fill?Gt(t._fill,e,n,r*2,a,o):null,t._stroke?.width){let s=i+r*2;e.strokeStyle=Gt(t._stroke,e,n,s,a,o)}}_setupDropShadow(e,t,n,r){e.fillStyle=`black`,e.strokeStyle=`black`;let i=t.dropShadow,a=i.color,o=i.alpha;e.shadowColor=c.shared.setValue(a).setAlpha(o).toRgbaString();let s=i.blur*n,l=i.distance*n;e.shadowBlur=s,e.shadowOffsetX=Math.cos(i.angle)*l,e.shadowOffsetY=Math.sin(i.angle)*l+r}_getAlignmentOffset(e,t,n){return n===`right`?t-e:n===`center`?(t-e)/2:0}_drawLetterSpacing(e,t,n,r,i,a=!1,o=0){let{context:s}=n,c=t.letterSpacing,l=!1;if(Vt.experimentalLetterSpacingSupported&&(Vt.experimentalLetterSpacing?(s.letterSpacing=`${c}px`,s.textLetterSpacing=`${c}px`,l=!0):(s.letterSpacing=`0px`,s.textLetterSpacing=`0px`)),(c===0||l)&&o===0){a?s.strokeText(e,r,i):s.fillText(e,r,i);return}if(o!==0&&(c===0||l)){let t=e.split(` `),n=r,c=s.measureText(` `).width;for(let e=0;e<t.length;e++)a?s.strokeText(t[e],n,i):s.fillText(t[e],n,i),n+=s.measureText(t[e]).width+c+o;return}let u=r,d=Vt.graphemeSegmenter(e),f=s.measureText(e).width,p=0;for(let e=0;e<d.length;++e){let t=d[e];a?s.strokeText(t,u,i):s.fillText(t,u,i);let n=``;for(let t=e+1;t<d.length;++t)n+=d[t];p=s.measureText(n).width,u+=f-p+c,t===` `&&(u+=o),f=p}}},Yt=class e extends S{constructor(t={}){super(),this.uid=O(`textStyle`),this._tick=0,this._cachedFontString=null,Zt(t),t instanceof e&&(t=t._toObject());let n={...e.defaultTextStyle,...t};for(let e in n){let t=e;this[t]=n[e]}this._tagStyles=t.tagStyles??void 0,this.update(),this._tick=0}get align(){return this._align}set align(e){this._align!==e&&(this._align=e,this.update())}get breakWords(){return this._breakWords}set breakWords(e){this._breakWords!==e&&(this._breakWords=e,this.update())}get dropShadow(){return this._dropShadow}set dropShadow(t){this._dropShadow!==t&&(this._dropShadow=typeof t==`object`&&t?this._createProxy({...e.defaultDropShadow,...t}):t?this._createProxy({...e.defaultDropShadow}):null,this.update())}get fontFamily(){return this._fontFamily}set fontFamily(e){this._fontFamily!==e&&(this._fontFamily=e,this.update())}get fontSize(){return this._fontSize}set fontSize(e){this._fontSize!==e&&(this._fontSize=typeof e==`string`?parseInt(e,10):e,this.update())}get fontStyle(){return this._fontStyle}set fontStyle(e){this._fontStyle!==e&&(this._fontStyle=e.toLowerCase(),this.update())}get fontVariant(){return this._fontVariant}set fontVariant(e){this._fontVariant!==e&&(this._fontVariant=e,this.update())}get fontWeight(){return this._fontWeight}set fontWeight(e){this._fontWeight!==e&&(this._fontWeight=e,this.update())}get leading(){return this._leading}set leading(e){this._leading!==e&&(this._leading=e,this.update())}get letterSpacing(){return this._letterSpacing}set letterSpacing(e){this._letterSpacing!==e&&(this._letterSpacing=e,this.update())}get lineHeight(){return this._lineHeight}set lineHeight(e){this._lineHeight!==e&&(this._lineHeight=e,this.update())}get padding(){return this._padding}set padding(e){this._padding!==e&&(this._padding=e,this.update())}get filters(){return this._filters}set filters(e){this._filters!==e&&(this._filters=Object.freeze(e),this.update())}get trim(){return this._trim}set trim(e){this._trim!==e&&(this._trim=e,this.update())}get textBaseline(){return this._textBaseline}set textBaseline(e){this._textBaseline!==e&&(this._textBaseline=e,this.update())}get whiteSpace(){return this._whiteSpace}set whiteSpace(e){this._whiteSpace!==e&&(this._whiteSpace=e,this.update())}get wordWrap(){return this._wordWrap}set wordWrap(e){this._wordWrap!==e&&(this._wordWrap=e,this.update())}get wordWrapWidth(){return this._wordWrapWidth}set wordWrapWidth(e){this._wordWrapWidth!==e&&(this._wordWrapWidth=e,this.update())}get fill(){return this._originalFill}set fill(e){e!==this._originalFill&&(this._originalFill=e,this._isFillStyle(e)&&(this._originalFill=this._createProxy({...Pe.defaultFillStyle,...e},()=>{this._fill=je({...this._originalFill},Pe.defaultFillStyle)})),this._fill=je(e===0?`black`:e,Pe.defaultFillStyle),this.update())}get stroke(){return this._originalStroke}set stroke(e){e!==this._originalStroke&&(this._originalStroke=e,this._isFillStyle(e)&&(this._originalStroke=this._createProxy({...Pe.defaultStrokeStyle,...e},()=>{this._stroke=ke({...this._originalStroke},Pe.defaultStrokeStyle)})),this._stroke=ke(e,Pe.defaultStrokeStyle),this.update())}get tagStyles(){return this._tagStyles}set tagStyles(e){this._tagStyles!==e&&(this._tagStyles=e??void 0,this.update())}update(){this._tick++,this._cachedFontString=null,this.emit(`update`,this)}reset(){let t=e.defaultTextStyle;for(let e in t)this[e]=t[e]}assign(e){for(let t in e){let n=t;this[n]=e[t]}return this}get styleKey(){return`${this.uid}-${this._tick}`}get _fontString(){return this._cachedFontString===null&&(this._cachedFontString=Ut(this)),this._cachedFontString}_toObject(){return{align:this.align,breakWords:this.breakWords,dropShadow:this._dropShadow?{...this._dropShadow}:null,fill:this._fill?{...this._fill}:void 0,fontFamily:this.fontFamily,fontSize:this.fontSize,fontStyle:this.fontStyle,fontVariant:this.fontVariant,fontWeight:this.fontWeight,leading:this.leading,letterSpacing:this.letterSpacing,lineHeight:this.lineHeight,padding:this.padding,stroke:this._stroke?{...this._stroke}:void 0,textBaseline:this.textBaseline,trim:this.trim,whiteSpace:this.whiteSpace,wordWrap:this.wordWrap,wordWrapWidth:this.wordWrapWidth,filters:this._filters?[...this._filters]:void 0,tagStyles:this._tagStyles?{...this._tagStyles}:void 0}}clone(){return new e(this._toObject())}_getFinalPadding(){let e=0;if(this._filters)for(let t=0;t<this._filters.length;t++)e+=this._filters[t].padding;return Math.max(this._padding,e)}destroy(e=!1){if(this.removeAllListeners(),typeof e==`boolean`?e:e?.texture){let t=typeof e==`boolean`?e:e?.textureSource;this._fill?.texture&&this._fill.texture.destroy(t),this._originalFill?.texture&&this._originalFill.texture.destroy(t),this._stroke?.texture&&this._stroke.texture.destroy(t),this._originalStroke?.texture&&this._originalStroke.texture.destroy(t)}this._fill=null,this._stroke=null,this.dropShadow=null,this._originalStroke=null,this._originalFill=null}_createProxy(e,t){return new Proxy(e,{set:(e,n,r)=>e[n]===r||(e[n]=r,t?.(n,r),this.update(),!0)})}_isFillStyle(e){return(e??null)!==null&&!(c.isColorLike(e)||e instanceof Fe||e instanceof Ne)}};Yt.defaultDropShadow={alpha:1,angle:Math.PI/6,blur:0,color:`black`,distance:5},Yt.defaultTextStyle={align:`left`,breakWords:!1,dropShadow:null,fill:`black`,fontFamily:`Arial`,fontSize:26,fontStyle:`normal`,fontVariant:`normal`,fontWeight:`normal`,leading:0,letterSpacing:0,lineHeight:0,padding:0,stroke:null,textBaseline:`alphabetic`,trim:!1,whiteSpace:`pre`,wordWrap:!1,wordWrapWidth:100};var Xt=Yt;function Zt(t){let n=t;if(typeof n.dropShadow==`boolean`&&n.dropShadow){let e=Xt.defaultDropShadow;t.dropShadow={alpha:n.dropShadowAlpha??e.alpha,angle:n.dropShadowAngle??e.angle,blur:n.dropShadowBlur??e.blur,color:n.dropShadowColor??e.color,distance:n.dropShadowDistance??e.distance}}if(n.strokeThickness!==void 0){d(a,`strokeThickness is now a part of stroke`);let e=n.stroke,r={};if(c.isColorLike(e))r.color=e;else if(e instanceof Fe||e instanceof Ne)r.fill=e;else if(Object.hasOwnProperty.call(e,`color`)||Object.hasOwnProperty.call(e,`fill`))r=e;else throw Error(`Invalid stroke value.`);t.stroke={...r,width:n.strokeThickness}}if(Array.isArray(n.fillGradientStops)){if(d(a,"gradient fill is now a fill pattern: `new FillGradient(...)`"),!Array.isArray(n.fill)||n.fill.length===0)throw Error(`Invalid fill value. Expected an array of colors for gradient fill.`);n.fill.length!==n.fillGradientStops.length&&e(`The number of fill colors must match the number of fill gradient stops.`);let r=new Fe({start:{x:0,y:0},end:{x:0,y:1},textureSpace:`local`}),i=n.fillGradientStops.slice(),o=n.fill.map(e=>c.shared.setValue(e).toNumber());i.forEach((e,t)=>{r.addColorStop(e,o[t])}),t.fill={fill:r}}}var Qt=!1;function $t(t){if(Qt)return;let n=new r({scaleMode:t.scaleMode});t._resourceId!==n._resourceId&&(Qt=!0,e(`Text textureStyle: only scaleMode is applied to a text texture, the other fields are ignored`))}function en(e,t){let{texture:n,bounds:r}=e,i=t._style._getFinalPadding();s(r,t._anchor,n);let a=t._anchor._x*i*2,o=t._anchor._y*i*2;r.minX-=i-a,r.minY-=i-o,r.maxX-=i-a,r.maxY-=i-o}var tn=class extends Te{},nn=class{constructor(e){this._renderer=e,e.runners.resolutionChange.add(this),e.runners.contextChange.add(this),this._managedTexts=new Oe({renderer:e,type:`renderable`,onUnload:this.onTextUnload.bind(this),name:`canvasText`})}resolutionChange(){for(let e in this._managedTexts.items){let t=this._managedTexts.items[e];t?._autoResolution&&t.onViewUpdate()}}contextChange(){for(let e in this._managedTexts.items)this._managedTexts.items[e]?.unload()}validateRenderable(e){let t=this._getGpuText(e),n=e.styleKey;return t.currentKey!==n||e._didTextUpdate}addRenderable(e,t){let n=this._getGpuText(e);if(e._didTextUpdate||n.currentKey!==e.styleKey){let t=e._autoResolution?this._renderer.resolution:e.resolution;(n.currentKey!==e.styleKey||e._resolution!==t)&&this._updateGpuText(e),e._didTextUpdate=!1,en(n,e)}this._renderer.renderPipes.batch.addToBatch(n,t)}updateRenderable(e){let t=this._getGpuText(e);t._batcher.updateElement(t)}_updateGpuText(e){let t=this._getGpuText(e);t.texture&&this._renderer.canvasText.decreaseReferenceCount(t.currentKey),e._resolution=e._autoResolution?this._renderer.resolution:e.resolution,t.texture=this._renderer.canvasText.getManagedTexture(e),t.currentKey=e.styleKey}_getGpuText(e){return e._gpuData[this._renderer.uid]||this.initGpuText(e)}initGpuText(e){let t=new tn;return t.currentKey=`--`,t.renderable=e,t.transform=e.groupTransform,t.bounds={minX:0,maxX:1,minY:0,maxY:0},t.roundPixels=this._renderer._roundPixels|e._roundPixels,e._gpuData[this._renderer.uid]=t,this._managedTexts.add(e),t}onTextUnload(e){let t=e._gpuData[this._renderer.uid];if(!t)return;let{canvasText:n}=this._renderer;n.getReferenceCount(t.currentKey)>0?n.decreaseReferenceCount(t.currentKey):t.texture&&n.returnTexture(t.texture)}destroy(){this._managedTexts.destroy(),this._renderer=null}};nn.extension={type:[p.WebGLPipes,p.WebGPUPipes,p.CanvasPipes],name:`text`};var rn=class{constructor(e,t){this._activeTextures={},this._renderer=e,this._retainCanvasContext=t}getTexture(e,t,n,r){typeof e==`string`&&(d(`8.0.0`,`CanvasTextSystem.getTexture: Use object TextOptions instead of separate arguments`),e={text:e,style:n,resolution:t}),e.style instanceof Xt||(e.style=new Xt(e.style)),typeof e.text!=`string`&&(e.text=e.text.toString());let{text:i,style:a,textureStyle:o,autoGenerateMipmaps:s}=e,c=e.resolution??this._renderer.resolution,{frame:l,canvasAndContext:u}=Jt.getCanvasAndContext({text:i,style:a,resolution:c}),f=Ie(u.canvas,l.width,l.height,c,s,o?.scaleMode);if(a.trim&&(l.pad(a.padding),f.frame.copyFrom(l),f.frame.scale(1/c),f.updateUvs()),a.filters){let e=this._applyFilters(f,a.filters);return this.returnTexture(f),Jt.returnCanvasAndContext(u),e}return this._renderer.texture.initSource(f._source),this._retainCanvasContext||Jt.returnCanvasAndContext(u),f}returnTexture(e){let t=e.source,r=t.resource;if(this._retainCanvasContext&&r?.getContext){let e=r.getContext(`2d`);e&&Jt.returnCanvasAndContext({canvas:r,context:e})}t.resource=null,t.uploadMethodId=`unknown`,t.alphaMode=`no-premultiply-alpha`,n.returnTexture(e)}renderTextToCanvas(){d(`8.10.0`,`CanvasTextSystem.renderTextToCanvas: no longer supported, use CanvasTextSystem.getTexture instead`)}getManagedTexture(e){e._resolution=e._autoResolution?this._renderer.resolution:e.resolution;let t=e.styleKey;if(this._activeTextures[t])return this._increaseReferenceCount(t),this._activeTextures[t].texture;let n=this.getTexture({text:e.text,style:e.style,resolution:e._resolution,textureStyle:e.textureStyle,autoGenerateMipmaps:e.autoGenerateMipmaps});return this._activeTextures[t]={texture:n,usageCount:1},n}decreaseReferenceCount(e){let t=this._activeTextures[e];t&&(t.usageCount--,t.usageCount===0&&(this.returnTexture(t.texture),this._activeTextures[e]=null))}getReferenceCount(e){return this._activeTextures[e]?.usageCount??0}_increaseReferenceCount(e){this._activeTextures[e].usageCount++}_applyFilters(e,t){let n=this._renderer.renderTarget.renderTarget,r=this._renderer.filter.generateFilteredTexture({texture:e,filters:t});return this._renderer.renderTarget.bind({target:n,clear:!1}),r}destroy(){this._renderer=null;for(let e in this._activeTextures)this._activeTextures[e]&&this.returnTexture(this._activeTextures[e].texture);this._activeTextures=null}},an=class extends rn{constructor(e){super(e,!0)}};an.extension={type:[p.CanvasSystem],name:`canvasText`};var on=class extends rn{constructor(e){super(e,!1)}};on.extension={type:[p.WebGLSystem,p.WebGPUSystem],name:`canvasText`},y.add(an),y.add(on),y.add(nn);var sn=class extends at{constructor(...e){let t=ot(e,`Text`);super(t,Xt),this.renderPipeId=`text`,t.textureStyle&&(this.textureStyle=t.textureStyle instanceof r?t.textureStyle:new r(t.textureStyle),$t(this.textureStyle)),this.autoGenerateMipmaps=t.autoGenerateMipmaps??C.defaultOptions.autoGenerateMipmaps}updateBounds(){let e=this._bounds,t=this._anchor,n=0,r=0;if(this._style.trim){let{frame:e,canvasAndContext:t}=Jt.getCanvasAndContext({text:this.text,style:this._style,resolution:1});Jt.returnCanvasAndContext(t),n=e.width,r=e.height}else{let e=Vt.measureText(this._text,this._style);n=e.width,r=e.height}e.minX=-t._x*n,e.maxX=e.minX+n,e.minY=-t._y*r,e.maxY=e.minY+r}},cn={oubliette:`forgotten cell`,ossuary:`bone vault`,"charnel pit":`bone pit`,"bone midden":`bone heap`,narthex:`temple entrance`,undercroft:`lower vault`,adit:`mine entrance`,stope:`mined-out chamber`,"collapsed stope":`collapsed chamber`,winze:`inner shaft`,"haulage way":`cart tunnel`,drift:`side tunnel`,buttery:`ale store`,kurgan:`burial mound`},ln=e=>cn[e]??e,un=[10049346,6055024,11045724,8021590,8354644],H=L,U=3.52,W=2.048;function dn(e,t,n,r,i){let a=[],o=e.length/2;for(let s=0;s<o;s++){let[c,l,u,d]=[e[s*2],e[s*2+1],e[(s+1)%o*2],e[(s+1)%o*2+1]],f=(c-t)*r+(l-n)*i,p=(u-t)*r+(d-n)*i;if(f<=0&&a.push(c,l),f<=0!=p<=0){let e=f/(f-p);a.push(c+(u-c)*e,l+(d-l)*e)}}return a}var fn=class{pos=[];color=[];roof=[];index=[];mat=3;code=-1;seed=0;vert(e,t,n,r,i=0,a=0,o=-1,s=1){return this.pos.push(e,t),this.color.push((n>>16&255)/255,(n>>8&255)/255,(n&255)/255,r),this.roof.push(i*s,a,o,s),this.pos.length/2-1}face(e,t,n,r=1,i=this.code){let a=this.pos.length/2,o=e.length/2;for(let a=0;a<o;a++)this.vert(e[a*2],e[a*2+1],n,r,t[a*3],t[a*3+1],i,t[a*3+2]);for(let e=1;e+1<o;e++)this.index.push(a,a+e,a+e+1)}patch(e,t,n,r=1){let i=Me(e);if(!i.length)return;let a=this.pos.length/2;for(let i=0;i<e.length;i+=2)this.vert(e[i],e[i+1],n,r,...t(e[i],e[i+1]),this.code);for(let e of i)this.index.push(a+e)}tri(e,t,n){this.index.push(e,t,n)}poly(e,t,n=1){let r=Me(e);if(!r.length)return;let i=this.pos.length/2;for(let r=0;r<e.length;r+=2)this.vert(e[r],e[r+1],t,n);for(let e of r)this.index.push(i+e)}line(e,t,n,r,i,a,o,s=0){let c=Math.hypot(n-e,r-t);if(c<1e-6)return;let[l,u]=[(n-e)/c,(r-t)/c],[d,f,p,m]=[e-l*s,t-u*s,n+l*s,r+u*s],h=this.pos.length/2,g=-2-i/2,_=a===H?2:1;for(let[e,t,n]of[[d,f,_],[p,m,_],[p,m,-_],[d,f,-_]])this.pos.push(e,t),this.color.push((a>>16&255)/255,(a>>8&255)/255,(a&255)/255,o),this.roof.push(-u,l,g,n);this.index.push(h,h+1,h+2,h,h+2,h+3)}outline(e,t,n,r=1){let i=e.length/2;for(let a=0;a<i;a++)this.line(e[a*2],e[a*2+1],e[(a+1)%i*2],e[(a+1)%i*2+1],t,n,r,t/2)}ink(e,t){let n=Me(e),r=e.length/2,i=I(e)>0?1:-1,a=(t,n)=>{let[r,a]=[e[n*2]-e[t*2],e[n*2+1]-e[t*2+1]],o=Math.hypot(r,a)||1;return[i*a/o,-i*r/o]},o=this.pos.length/2;for(let n=0;n<r;n++){let[i,o]=a((n+r-1)%r,n),[s,c]=a(n,(n+1)%r),l=Math.max(.35,1+i*s+o*c);this.vert(e[n*2],e[n*2+1],H,1),this.roof.splice(-4,4,(i+s)/l,(o+c)/l,-1.25,t)}for(let e of n)this.index.push(o+e)}build(){return{pos:new Float32Array(this.pos),color:new Float32Array(this.color),roof:new Float32Array(this.roof),index:new Uint32Array(this.index)}}};function pn(e,t=0,n=!0){let r=new fn;for(let i of e){if(!n||!mn(i,t))continue;let e=64*(.25+.3*i.floors),a=wr(i),o=i.battlements||i.pts.length<6?null:zn(i);for(let t of cr(i)??[a??i.pts])r.poly((o?.roofed?Bn(t,o):t).map(t=>t+e),0,.28)}for(let i of e){if(i.battlements||i.pts.length<6)continue;let e=i.tint>=0&&i.tint<un.length&&i.shade===2?un[i.tint]:He[i.material]===void 0?un[3]:Ye(i.material,i.shade),a=i.tint>=0||i.shape===bn?e:z(e,.955+.09*((i.idx*1597334677>>>0)%1024/1023));r.mat=i.barrel?xn:i.material===12?1:i.material<He.length?i.material:3,r.code=r.mat+16*Math.min(15,i.wear>>4),r.seed=(i.idx*2654435761>>>0)%509*.73;let o=i.shape===bn||i.shape===yn&&!i.cone,s=cr(i);if(s){if(o)for(let e of s)br(r,e,a);else{let e=lr(i.pts,i.parts.find(e=>e.kind===Tn).pts).filter(e=>e.length>0);if(e.length)hr(r,e,a,!1);else for(let e of s)br(r,e,a)}r.outline(i.pts,U,H),r.outline(i.parts.find(e=>e.kind===Tn).pts,U,H);let e=i.parts.find(e=>e.kind===er);e&&e.pts.length===8&&tr(r,e.pts,a),Zn(r,i,a,o);continue}let c=i.parts.find(e=>e.kind===12);if(c){sr(r,i.pts,c.pts,Ve[c.top]??a,c.top,i.parts.filter(e=>e.kind===kn).map(e=>e.pts),a,i.parts.find(e=>e.kind===An)?.pts);continue}i.parts.some(e=>e.kind===On)||Fn(r,i);let l=i.parts.find(e=>e.kind===Nn),u=i.parts.find(e=>e.kind===jn);if(l&&u&&l.pts.length===8){if(o)br(r,u.pts,a);else{let e=pe(u.pts).map(e=>e.pts);for(let t of e)gr(r,t,a);if(e.length>1)for(let t of e)r.outline(t,W,H)}r.outline(u.pts,U,H),In(r,l.pts);continue}if(i.parts.some(e=>e.kind===$n)){ir(r,i,a),r.outline(i.pts,U,H);continue}let d=i.parts.find(e=>e.kind===Dn),f=i.parts.find(e=>e.kind===En);if(d&&f&&!i.cone&&i.shape===yn){Cr(r,i.pts,a),r.outline(i.pts,U,H);continue}if(d&&f){o?(br(r,d.pts,a),br(r,f.pts,a),r.outline(f.pts,W,H)):mr(r,i.pts,d.pts,f.pts,a,i.shape===_n),r.outline(i.pts,U,H);continue}if(!i.cone&&i.shape===yn){Cr(r,i.pts,a),n&&be(r,i,i.material===11?a:xr),r.outline(i.pts,U,H);continue}if(!i.cone&&i.shape===bn&&(i.material===Cn||i.material===Sn)){let e=pe(i.pts).map(e=>e.pts);for(let t of e)Dr(r,t,a,i.material===Sn);if(i.smoke&&Pr(r,e[0],.28),e.length>1)for(let t of e)r.outline(t,W,H);r.outline(i.pts,U,H);continue}if(!i.cone&&o){br(r,i.pts,a),i.smoke&&Pr(r,i.pts,Nr(i),7232070),n&&be(r,i,a),r.outline(i.pts,U,H),mn(i,t)&&ce(r,i);continue}let p=i.parts.filter(e=>e.kind===On).map(e=>e.pts);if(p.length>1&&!i.cone&&(i.shape===gn||i.shape===_n)){hr(r,p,a,i.shape===_n),i.smoke?Pr(r,p[0],.28):_e(r,{...i,floors:1},p[0],a);for(let[e,t,n,i]of F(p))r.line(e,t,n,i,U,H,1,U/2);Zn(r,i,a,!1),ue(r,i,p[0]),mn(i,t)&&ce(r,i);continue}let m=i.cone?null:wr(i);if(m){let e=i.tint>=0&&i.tint<un.length&&i.shade===2,t=!e&&i.yurt,n=t?Be:Ge,o=!e&&!t&&Or(m)>kr,s=e?a:o?Ar[i.shade]??Ar[0]:n[i.shade]??n[0];o?jr(r,m,s):Er(r,m,s,t?Tr[i.shade]??null:null,t&&(i.shade===7||i.shade===5)),i.smoke&&Pr(r,m,.5),r.outline(m,U,H),Mr(r,m,s);continue}let h=pe(i.pts).map(e=>e.pts);for(let e of h)i.cone||i.shape===vn?ur(r,e,a):i.shape===_n?vr(r,e,a):gr(r,e,a);if(i.smoke&&Pr(r,h[0],i.cone||i.shape===vn?.5:.28),h.length>1)for(let e of h)r.outline(e,W,H);r.outline(i.pts,U,H),h.length===1&&!i.cone&&(_e(r,i,h[0],a),(i.shape===gn||i.shape===_n)&&ue(r,i,h[0])),!i.cone&&mn(i,t)&&ce(r,i)}return r.build()}function mn(e,t){if(!t||e.pts.every(e=>e>=0&&e<t))return!0;let n=hn(e.pts),r=e=>n.reduce((t,n,r)=>r%2===e?t+n:t,0)/(n.length/2);return[r(0),r(1)].every(e=>e>=0&&e<t)}function hn(e){return pe(e).map(e=>e.pts).reduce((e,t)=>Math.abs(I(t))>Math.abs(I(e))?t:e)}var gn=0,_n=1,vn=2,yn=3,bn=4,xn=13,Sn=4,Cn=9,wn=5,Tn=5,En=6,Dn=7,On=11,kn=13,An=14,jn=0;function Mn(e){let t=[...e].sort((e,t)=>e[0]-t[0]||e[1]-t[1]),n=(e,t,n)=>(t[0]-e[0])*(n[1]-e[1])-(t[1]-e[1])*(n[0]-e[0]),r=[];for(let e of t){for(;r.length>=2&&n(r[r.length-2],r[r.length-1],e)<=0;)r.pop();r.push(e)}let i=[];for(let e of t.reverse()){for(;i.length>=2&&n(i[i.length-2],i[i.length-1],e)<=0;)i.pop();i.push(e)}return[...r.slice(0,-1),...i.slice(0,-1)]}var Nn=2,Pn=10;function Fn(e,t){let n=t.parts.find(e=>e.kind===Pn);if(!n||n.pts.length!==8)return;let[r,i,a,o,s,c]=n.pts,l=Math.hypot(a-r,o-i);if(l<64)return;let[u,d]=[(a-r)/l,(o-i)/l],[f,p]=[-d,u];f*(s-a)+p*(c-o)>0&&([f,p]=[-f,-p]);let m=20.48;e.line(r+f*m*.5,i+p*m*.5,a+f*m*.5,o+p*m*.5,m,0,.28);let h=Math.max(1,Math.round(l/128)),g=15.36;for(let t=0;t<=h;t++){let n=l*t/h,[a,o]=[r+u*n+f*g*.6,i+d*n+p*g*.6],s=[a-u*g-f*g,o-d*g-p*g,a+u*g-f*g,o+d*g-p*g,a+u*g+f*g,o+d*g+p*g,a-u*g+f*g,o-d*g+p*g];e.poly(s.map(e=>e+7.68),0,.3),e.poly(s,11840926),e.outline(s,W,H)}}function In(e,t){let[n,r]=[0,0];for(let e=0;e<8;e+=2)[n,r]=[n+t[e]/4,r+t[e+1]/4];let i=140.8,a=[];for(let e=0;e<8;e+=2)a.push([t[e],t[e+1]],[t[e]+i,t[e+1]+i]);a.push([n+268.8,r+268.8]),e.poly(Mn(a).flat(),0,.32),e.poly(t,11774616),e.outline(t,U,H);let o=e=>t.map((t,i)=>(i%2?r:n)+(t-(i%2?r:n))*e),s=o(.86),c=6984322,l=I(s)>0;for(let t=0;t<4;t++){let[i,a,o,u]=[s[t*2],s[t*2+1],s[(t+1)%4*2],s[(t+1)%4*2+1]],d=Math.hypot(o-i,u-a)||1,[f,p]=[(u-a)/d,-(o-i)/d];l||([f,p]=[-f,-p]);let m=(-(f+p)/Math.SQRT2+1)/2;e.poly([i,a,o,u,n,r],z(c,.86+.28*m));for(let t=1;t<4;t++){let s=t/4;e.line(i+(n-i)*s,a+(r-a)*s,o+(n-o)*s,u+(r-u)*s,W,z(c,.72),.8)}}for(let t=0;t<8;t+=2)e.line(s[t],s[t+1],n,r,W,H,1);e.outline(s,U,H);let u=o(.3);e.poly(u.map(e=>e+11.52),0,.3),e.poly(u,2762274);let d=e=>{let[t,n,r,i,a,o]=[u[e],u[e+1],u[(e+2)%8],u[(e+3)%8],u[(e+6)%8],u[(e+7)%8]],s=.3,[c,l,d,f]=[(r-t)*s,(i-n)*s,(a-t)*s,(o-n)*s];return[t,n,t+c,n+l,t+c+d,n+l+f,t+d,n+f]};for(let t=0;t<8;t+=2){let n=d(t);e.poly(n,14076850),e.outline(n,W,H)}let f=Math.hypot(u[2]-u[0],u[3]-u[1])*.22,p=[];for(let e=0;e<10;e++)p.push(n+f*Math.cos(e*Math.PI/5),r+f*Math.sin(e*Math.PI/5));e.poly(p,13214014),e.outline(p,W,H),e.outline(u,W,H)}var Ln=2.5*B,Rn=1.75*B,G=.6*B;function zn(e){let t=e.parts.find(e=>e.kind===Pn);if(!t||t.pts.length!==8||e.cone)return null;let n=e.parts.find(e=>e.kind===Tn),r=e.shape===bn||e.shape===yn&&!e.cone,i;if(n&&e.pts.length===8&&n.pts.length===8)i=lr(e.pts,n.pts);else if(i=e.parts.filter(e=>e.kind===On).map(e=>e.pts),i.length<2||e.shape!==gn&&e.shape!==_n)return null;let[a,o,s,c,l,u]=t.pts,d=Math.hypot(s-a,c-o);if(d<64)return null;let[f,p]=[(s-a)/d,(c-o)/d],[m,h]=[-p,f];m*(l-s)+h*(u-c)>0&&([m,h]=[-m,-h]);let g=(e,t)=>[a+f*e+m*t,o+p*e+h*t],_=0,v=null;for(let e of i){if(e.length!==8)continue;let[t,n]=[0,0];for(let r=0;r<4;r++)[t,n]=[t+e[r*2]/4,n+e[r*2+1]/4];let[r,i,a]=[1/0,0,!0];for(let o of[7.68,d/2,d-7.68]){let[s,c]=g(o,-1.28),[l,u]=_r(e,s,c,-m,-h,t,n,768);if(!(u>l)||l>6.4||u>=761.6){a=!1;break}r=Math.min(r,u),i=Math.max(i,u)}!a||i-r>38.4||r<128||r>512||(!v||r<_)&&([v,_]=[e,r])}return{p:g,len:d,depth:v?_:0,ux:f,uy:p,nx:m,ny:h,roofed:!!v&&!r,court:n?.pts??null,arms:i}}function Bn(e,t){let{p:n,len:r,depth:i}=t,a=Vn(e,n(-G,0),n(r+G,0),n(-G,Ln),n(r+G,Ln));return a=Vn(a,n(-G,-i),n(r+G,-i),n(-G,-i-Rn),n(r+G,-i-Rn)),a}function Vn(e,t,n,r,i){let a=e.length/2,o=9.6;for(let s=0;s<a;s++){let c=(s+1)%a,[l,u]=[e[c*2]-e[s*2],e[c*2+1]-e[s*2+1]],d=Math.hypot(l,u);if(d<1e-6)continue;let f=t=>[((t[0]-e[s*2])*l+(t[1]-e[s*2+1])*u)/d,Math.abs((t[0]-e[s*2])*u-(t[1]-e[s*2+1])*l)/d],[[p,m],[h,g]]=[f(t),f(n)];if(m>o||g>o||Math.min(p,h)<-9.6||Math.max(p,h)>d+o)continue;let _=p<h?[...t,...r,...i,...n]:[...n,...i,...r,...t];return[...e.slice(0,c*2||a*2),..._,...e.slice(c*2||a*2)]}return e}function Hn(e,t){let n=t.length/2,[r,i]=[0,0];for(let e=0;e<n;e++)[r,i]=[r+t[e*2]/n,i+t[e*2+1]/n];let a=e;for(let e=0;e<n&&a.length>=6;e++){let[o,s,c,l]=[t[e*2],t[e*2+1],t[(e+1)%n*2],t[(e+1)%n*2+1]],[u,d]=[-(l-s),c-o];(r-o)*u+(i-s)*d>0&&([u,d]=[-u,-d]),a=dn(a,o,s,u,d)}return a}function Un(e,t,n){let r=e.length/2,i=!1;for(let a=0,o=r-1;a<r;o=a++){let[r,s,c,l]=[e[a*2],e[a*2+1],e[o*2],e[o*2+1]];s>n!=l>n&&t<(c-r)*(n-s)/(l-s)+r&&(i=!i)}return i}var Wn=9735035,Gn=12892836,Kn=[10327171,9208948,10853771],qn=7228205,Jn=9069632,Yn=3878948,Xn=2826777;function Zn(e,t,n,r){let i=zn(t);if(!i)return;let{p:a,len:o,depth:s,ux:c,uy:l,nx:u,ny:d,court:f,arms:p}=i,m=i.roofed&&!r,h=(e,t,n,r)=>[...a(e,n),...a(t,n),...a(t,r),...a(e,r)],g=e=>{if(f)return Hn(e,f);let n=e.length/2,[r,i]=[0,0];for(let t=0;t<n;t++)[r,i]=[r+e[t*2]/n,i+e[t*2+1]/n];return p.some(e=>Un(e,r,i))||Un(t.pts,r,i)?[]:e},_=(t,n,r=1,i=1)=>{let a=i<0?g(t):t;return a.length>=6&&e.poly(a,n,r),a},v=(t,n=W,r=.85)=>{t.length>=6&&e.outline(t,n,H,r)},y=s>0?[1,-1]:[1],[b,x]=[o/2-2.5*B,o/2+2.5*B];for(let e of y){let t=e>0?0:-s,n=n=>t+e*n;for(let t of[b,x])for(let[r,i,a]of[[m||e<0?-.4:0,.45,.2],[.45,.95,.14],[.95,1.45,.08]])_(h(t-.32*B,t+.32*B,n(r*64),n(i*64)),Yn,a,e);let r=Math.max(3,Math.round(o/(2.4*B)));for(let t=0;t<r;t++){let[i,a]=[o*t/r,o*(t+1)/r];v(_(h(i+.06*B,a-.06*B,n(-.15*B),n(4.2*B)),Kn[(t*7+(e>0?0:1))%3],1,e),W,.45)}for(let[t,r]of[[-2.6*B,0],[o,o+2.6*B]]){let i=h(t,r,n(-.4*B),n(2.6*B));_(i.map(e=>e+14.08),Xn,.22,e);let a=_(i,Wn,1,e);a.length<6||(_(h(t+.45*B,r-.45*B,n(.05*B),n(2.15*B)),Gn,1,e),v(a,W,1))}}let S=o/2;for(let[n,r]of[[-2.6*B-S,-2.6*B],[o+2.6*B,o+2.6*B+S]]){let[i,o]=a(n<0?n:r,-.3*B);if(!Un(t.pts,i,o))continue;let s=h(n,r,.05*B,.75*B);e.poly(s.map(e=>e+7.68),Xn,.2),e.poly(s,qn),e.poly(h(n+.2*B,r-.2*B,.4*B,.62*B),Jn);for(let t of[n+S/3,n+2*S/3])e.line(...a(t,.1*B),...a(t,.7*B),W*.7,H,.5);v(s,W,1)}if(m){let t=h(-G,o+G,Ln,-s-Rn);for(let[t,n]of[[-G,-1],[o+G,1]])if(!(n*(c+l)<=0))for(let[r,i]of[[.9,.18],[1.8,.12]])e.poly(h(t,t+n*r*B,-.05*B,-s+.05*B),Xn,i);vr(e,t,z(n,.97),[u,d]),e.outline(t,U,H);for(let e of y){let t=e>0?Ln:-s-Rn;for(let[n,r]of[[1.2,.1],[2.6,.06]])_(h(-G*.5,o+G*.5,t,t+e*n*B),Xn,r,e)}}else for(let[t,n]of[[1.2,.1],[2.6,.06]])e.poly(h(0,o,0,t*B),Xn,n);let C=c+l>0?-1.3*B:o+1.3*B,w=h(C-.3*B,C+.3*B,3.1*B,6.1*B);e.poly(w.map(e=>e+35.2),Xn,.16),e.poly(w,Jn),v(w,W,1),e.line(...a(C,2.2*B),...a(C,6.6*B),.14*B,3025446,1)}var Qn=4,$n=8,er=9;function tr(e,t,n){let r=z(n,.78);e.poly(t.map(e=>e+38.4),0,.34);let[i,a,o,s,c,l,u,d]=t,f=Math.hypot(o-i,s-a)||1,[p,m]=[(o-i)/f,(s-a)/f],[h,g,_,v]=[(i+u)/2,(a+d)/2,(o+c)/2,(s+l)/2],y=I(t)>0,b=dr(e,[i,a,o,s,_,v,h,g],i,a,o,s,nr(i,a,o,s,y,r));dr(e,[c,l,u,d,h,g,_,v],c,l,u,d,nr(c,l,u,d,y,r),b),e.line(h,g,_,v,W,H,1),e.outline(t,U,H);let x=Math.hypot(u-i,d-a)/2,[S,C]=[h+p*64*1.2,g+m*64*1.2],w=Math.min(38.4,x*.55),[T,E]=[-m,p],D=[S-p*w-T*w,C-m*w-E*w,S+p*w-T*w,C+m*w-E*w,S+p*w+T*w,C+m*w+E*w,S-p*w+T*w,C-m*w+E*w];e.poly(D.map(e=>e+16),0,.32),Fr(e,1,()=>ur(e,D,5133920)),e.outline(D,U,H)}function nr(e,t,n,r,i,a){let o=Math.hypot(n-e,r-t)||1,[s,c]=[(r-t)/o,-(n-e)/o];return i||([s,c]=[-s,-c]),z(a,rr(s,c))}function rr(e,t){let[n,r]=[-(e+t)/Math.SQRT2,(e-t)/Math.SQRT2];return 1+.14*n+.06*r*(1-.5*Math.abs(n))}function ir(e,t,n){let r=t.parts.find(e=>e.kind===jn&&e.pts.length===8),i=t.parts.find(e=>e.kind===$n),a=t.parts.find(e=>e.kind===Qn&&e.pts.length===8);if(!r||!i){for(let r of pe(t.pts))gr(e,r.pts,n);return}let[o,s,c,l,u,d,f,p]=r.pts,m=Math.hypot(f-o,p-s)/2,h=Math.hypot(c-o,l-s)||1,[g,_]=[(c-o)/h,(l-s)/h],[v,y]=[(c+u)/2,(l+d)/2],[b,x]=[(o+f)/2+g*m,(s+p)/2+_*m],S=I(r.pts)>0,C=dr(e,[o,s,c,l,v,y,b,x],o,s,c,l,nr(o,s,c,l,S,n));C=dr(e,[u,d,f,p,b,x,v,y],u,d,f,p,nr(u,d,f,p,S,n),C),C=dr(e,[f,p,o,s,b,x],f,p,o,s,nr(f,p,o,s,S,n),C),pr(e,b,x,v,y,n);let w=i.pts,T=w.length/2,E=I(w)>0;for(let t=1;t+2<T;t++){let[r,i,a,o]=[w[t*2],w[t*2+1],w[(t+1)*2],w[(t+1)*2+1]];C=fr(e,r,i,a,o,v,y,nr(r,i,a,o,E,n),C,m)}let D=Math.round((T-1)/2);for(let t=1;t+1<T;t++)Math.abs(t-D)%4==0&&pr(e,w[t*2],w[t*2+1],v,y,n,!0);if(!a){t.shape===yn&&Sr(e,(o+c+u+f)/4,(s+l+d+p)/4,m*.85,n);return}gr(e,a.pts,n,[-_,g]),e.outline(a.pts,W,H);let[O,k]=[0,0];for(let e=0;e<4;e++)[O,k]=[O+a.pts[e*2]/4,k+a.pts[e*2+1]/4];let[A,j]=[(o+f)/2,(s+p)/2],M=(O-A)*g+(k-j)*_;[O,k]=[A+g*M,j+_*M];let N=m*.82,[P,F]=[-_,g];if(t.shape===yn){let[t,r]=[1/0,-1/0];for(let e=0;e<4;e++)[t,r]=[Math.min(t,(a.pts[e*2]-O)*g+(a.pts[e*2+1]-k)*_),Math.max(r,(a.pts[e*2]-O)*g+(a.pts[e*2+1]-k)*_)];let i=Math.min(-t,r);Sr(e,O,k,Math.min(m*1.05,.95*Math.sqrt(m*m+i*i)/1.12),n);return}let ee=[O-g*N-P*N,k-_*N-F*N,O+g*N-P*N,k+_*N-F*N,O+g*N+P*N,k+_*N+F*N,O-g*N+P*N,k-_*N+F*N];Fr(e,1,()=>ur(e,ee,5133920)),e.outline(ee,U,H)}var ar={1:[3,8019781],2:[1,8093570],3:[8,-1],4:[3,8810575]};function or(e,t){let n=I(t)>0?1:-1;for(let r=0;r<t.length;r+=2){let i=(r+2)%t.length;e=dn(e,t[r],t[r+1],n*(t[i+1]-t[r+1]),-n*(t[i]-t[r]))}return e}function sr(e,t,n,r,i,a,o,s){e.poly(t,r),e.poly(n,qe);let c=Math.atan2(n[3]-n[1],n[2]-n[0]),[l,u]=[Math.cos(c),Math.sin(c)],[d,f]=[n[0],n[1]],p=e=>e.map((t,n)=>n%2?(e[n]-f)*l-(e[n-1]-d)*u:(e[n]-d)*l+(e[n+1]-f)*u),m=[p(t),p(n)],h=(t,n,r,i)=>{let a=m[0].filter((e,n)=>n%2==+!t);for(let o=Math.ceil(Math.min(...a)/n)*n;o<Math.max(...a);o+=n){let n=[];for(let e of i)for(let r=0;r<e.length;r+=2){let i=(r+2)%e.length,[a,s,c,l]=t?[e[r],e[i],e[r+1],e[i+1]]:[e[r+1],e[i+1],e[r],e[i]];a>o!=s>o&&n.push(c+(l-c)*(o-a)/(s-a))}n.sort((e,t)=>e-t);for(let i=0;i+1<n.length;i+=2){let[a,s]=t?[[o,n[i]],[o,n[i+1]]]:[[n[i],o],[n[i+1],o]];e.line(d+a[0]*l-a[1]*u,f+a[0]*u+a[1]*l,d+s[0]*l-s[1]*u,f+s[0]*u+s[1]*l,1.92,0,r)}}},g=I(n)>0?1:-1;for(let r of[64,128]){let i=[];for(let e=0,t=n.length/2;e<t;e++){let[a,o,s]=[(e+t-1)%t,e,(e+1)%t].map(e=>[n[e*2],n[e*2+1]]),[c,l]=[[o[0]-a[0],o[1]-a[1]],[s[0]-o[0],s[1]-o[1]]].map(([e,t])=>[g*t/Math.hypot(e,t),-g*e/Math.hypot(e,t)]);i.push(o[0]+(c[0]+l[0])*r,o[1]+(c[1]+l[1])*r)}i=or(i,t),e.outline(i,ze[0]*64,0,ze[1])}i===1?h(!1,16.001,.22,m):i===2&&(h(!1,32.001,.2,m),h(!0,64.001,.12,m));let _=I(n)>0,v=n.length/2;for(let t=0;t<v;t++){let r=(t+1)%v,[i,a,o,s]=[n[t*2],n[t*2+1],n[r*2],n[r*2+1]],c=Math.hypot(o-i,s-a)||1,[l,u]=[(_?-1:1)*(s-a)/c,(_?1:-1)*(o-i)/c],d=25.6*Math.max(0,l+u);d>1&&e.poly([i,a,o,s,o+l*d,s+u*d,i+l*d,a+u*d],0,.26)}let[y,b]=[H^1,Re(i)];e.outline(n,17.92,y),e.outline(n,12.16,b);for(let n of a){let r=or(n,t),a=Math.hypot(n[2]-n[0],n[3]-n[1]),[s,c]=[(n[2]-n[0])/a,(n[3]-n[1])/a],[l,u]=[(n[0]-n[6])/Math.hypot(n[0]-n[6],n[1]-n[7]),(n[1]-n[7])/Math.hypot(n[0]-n[6],n[1]-n[7])],[d,f]=[(n[0]+n[2])/2,(n[1]+n[3])/2],[p,m]=ar[i]??[e.mat,o];m<0?br(e,r,o):Fr(e,p,()=>vr(e,r,m)),e.outline(r,U,H);let h=(e,t)=>[d+s*e*64+l*t*64,f+c*e*64+u*t*64],g=(t,n,r,i)=>e.line(t[0],t[1],n[0],n[1],r*64,i,1);e.poly([...h(-1.06,-.16),...h(1.06,-.16),...h(1.06,.3),...h(-1.06,.3)],1840915,.45);for(let[e,t]of[[.1,y],[.055,7107452]]){for(let n=0;n<10;n++)g(h(-.9+n*.2,-.18),h(-.9+n*.2,.24),e,t);for(let n of[-.08,.1])g(h(-1,n),h(1,n),e,t)}for(let e of[-1,1])g(h(e,-.18),h(e,.18),.16,y)}if(e.outline(t,28.8,y),e.outline(t,23.04,b),s){let[t,r,i,a]=s,[o,c]=[(t+i)/2,(r+a)/2],l=Math.hypot(i-t,a-r)||1,[u,d]=[-(a-r)/l,(i-t)/l],f=n.length/2,p=[0,1].map(e=>n.reduce((t,n,r)=>t+(r%2===e?n/f:0),0));(o-p[0])*u+(c-p[1])*d<0&&([u,d]=[-u,-d]);let[m,h]=[o+u*.42*64,c+d*.42*64],[g,_]=[(i-t)/2*1.25,(a-r)/2*1.25];e.line(m-g,h-_,m+g,h+_,29.44,y,1,3.2),e.line(m-g,h-_,m+g,h+_,23.68,10722704,1),e.line(t,r,i,a,32,y,1,5.12);for(let[n,s]of[[t,r],[i,a]]){e.line(n+(o-n)*.08,s+(c-s)*.08,n+(o-n)*.94,s+(c-s)*.94,20.48,7029798,1);for(let t of[.35,.65])e.line(n+(o-n)*t-u*.15*64,s+(c-s)*t-d*.15*64,n+(o-n)*t+u*.15*64,s+(c-s)*t+d*.15*64,1.92,3022098,1)}}}function cr(e){let t=e.parts.find(e=>e.kind===Tn);if(!t||e.pts.length!==8||t.pts.length!==8)return null;let[n,r]=[e.pts,t.pts];return[0,1,2,3].map(e=>{let t=(e+1)%4;return[n[e*2],n[e*2+1],n[t*2],n[t*2+1],r[t*2],r[t*2+1],r[e*2],r[e*2+1]]})}function lr(e,t){let n=e.length/2;return[...Array(n).keys()].map(r=>{let i=(r+1)%n,[a,o,s,c]=[e[r*2],e[r*2+1],e[i*2],e[i*2+1]],l=Math.hypot(s-a,c-o)||1,[u,d]=[-(c-o)/l,(s-a)/l],f=(e,t)=>(e-a)*u+(t-o)*d,p=(f(t[r*2],t[r*2+1])+f(t[i*2],t[i*2+1]))/2;p<0&&([u,d]=[-u,-d]);let m=Math.abs(p);return m<3.2?[]:[a,o,s,c,s+u*m,c+d*m,a+u*m,o+d*m]})}function ur(e,t,n){let r=t.length/2,[i,a]=[0,0];for(let e=0;e<r;e++)[i,a]=[i+t[e*2]/r,a+t[e*2+1]/r];let o=I(t)>0,s=0;for(let e=0;e<r;e++){let[n,o,c,l]=[t[e*2],t[e*2+1],t[(e+1)%r*2],t[(e+1)%r*2+1]];s+=Math.abs((c-n)*(a-o)-(l-o)*(i-n))/(Math.hypot(c-n,l-o)||1)/r}let c=e.seed;for(let l=0;l<r;l++){let[u,d,f,p]=[t[l*2],t[l*2+1],t[(l+1)%r*2],t[(l+1)%r*2+1]];c=fr(e,u,d,f,p,i,a,nr(u,d,f,p,o,n),c,s)}let l=r>12?2:1;for(let o=0;o<r;o+=l)pr(e,i,a,t[o*2],t[o*2+1],n,!0);let u=7.68,d=[];for(let e=0;e<8;e++)d.push(i+u*Math.cos(e*Math.PI/4),a+u*Math.sin(e*Math.PI/4));e.poly(d,H)}function dr(e,t,n,r,i,a,o,s=e.seed){let c=Math.hypot(i-n,a-r);if(c<1e-6)return s;let[l,u]=[(i-n)/c,(a-r)/c],d=t.length/2,[f,p]=[0,0];for(let e=0;e<d;e++)[f,p]=[f+t[e*2]/d,p+t[e*2+1]/d];let[m,h]=[-u,l];(f-n)*m+(p-r)*h<0&&([m,h]=[-m,-h]);let g=[];for(let e=0;e<d;e++){let[i,a]=[t[e*2]-n,t[e*2+1]-r];g.push(s+(i*l+a*u)/B,(i*m+a*h)/B,1)}return e.face(t,g,o),s+c/B}function fr(e,t,n,r,i,a,o,s,c,l){let u=Math.hypot(r-t,i-n)/B;return e.face([t,n,r,i,a,o],[c,0,1,c+u,0,1,0,l/B,0],s),c+u}function pr(e,t,n,r,i,a,o=!1){let s=e.mat,c=Math.hypot(r-t,i-n);if(c<1e-6)return;let[l,u]=[-(i-n)/c,(r-t)/c];l+u>0&&([l,u]=[-l,-u]);let d=(s,c,d)=>e.line(t+l*d,n+u*d,r+l*d,i+u*d,s,z(a,c),1,o?0:s/3);if(s===0){let a=(o?.9:1.3)*B;d(a,.9,0),d(a*.5,1.08,a*.2);for(let s of o?[-.5]:[.5,-.5])e.line(t+l*a*s,n+u*a*s,r+l*a*s,i+u*a*s,W,H,1,o?0:a/3);return}s===2||s===7||s===xn?d((o?.35:.5)*B,.92,0):(s===5||s===6)&&d(.22*B,1.14,.12*B),e.line(t,n,r,i,W,H,s===4?.5:1)}function mr(e,t,n,r,i,a){let o=n.length/2,s=3.2,c=(e,t)=>r.some((n,i)=>i%2==0&&Math.abs(r[i]-e)<s&&Math.abs(r[i+1]-t)<s),l=-1;for(let e=0;e<o&&l<0;e++)c(n[e*2],n[e*2+1])&&c(n[(e+1)%o*2],n[(e+1)%o*2+1])&&(l=e);let[u,d]=[re(n),re(r)];if(l>=0&&ne(u)&&ne(d)){let t=(l+1)%o,[r,a]=[n[t*2]-n[l*2],n[t*2+1]-n[l*2+1]],s=Math.hypot(r,a)||1,[c,f]=[-a/s,r/s],[p,m]=[0,0];for(let e=0;e<o;e++)[p,m]=[p+n[e*2]/o,m+n[e*2+1]/o];let h=(n[l*2]-p)*c+(n[l*2+1]-m)*f>0?[c,f]:[-c,-f],g=N(u,h),_=N(d,[-h[1],h[0]]);if(_.halfW>=g.halfW*.98&&_.hi-_.lo>2.1*_.halfW){gr(e,d,i,[-h[1],h[0]]),gr(e,u,i,h,g.halfW);return}}for(let n of pe(t))(a?vr:gr)(e,n.pts,i)}function hr(e,t,n,r){let{faces:i,lines:a,top:o,cuts:s}=me(t,r),c=(e,t,n,r,i,a,s)=>{let c=Math.ceil(Math.hypot(n-e,r-t)/(.5*B)),l=[...Array(c).keys()].map(l=>{let[u,d]=[e+(n-e)*(l+.5)/c,t+(r-t)*(l+.5)/c],f=o(u+i*.1*B,d+a*.1*B);return f>-1/0&&o(u-i*.1*B,d-a*.1*B)-f>s}),[u,d]=[l.indexOf(!0)/c,(l.lastIndexOf(!0)+1)/c];return u<0?null:[e+(n-e)*u,t+(r-t)*u,e+(n-e)*d,t+(r-t)*d]};for(let t of i){let[r,i,a,o]=t.eave,s=[];for(let n=0;n<t.pts.length;n+=2){let[r,i]=[t.pts[n],t.pts[n+1]];s.push(e.seed+(r*t.s.ex+i*t.s.ey)/B,((r-t.s.ax)*t.s.nx+(i-t.s.ay)*t.s.ny)/B,1)}e.face(t.pts,s,nr(r,i,a,o,t.ccw,n))}if(r)for(let n of t){let{ux:t,uy:r,cx:i,cy:a}=N(n);for(let o=0;o<n.length;o+=2){let[s,l,u,d]=[n[o],n[o+1],n[(o+2)%n.length],n[(o+3)%n.length]],f=Math.hypot(u-s,d-l),[p,m]=[(u-s)/(f||1),(d-l)/(f||1)];if(f<B||Math.abs(p*t+m*r)>.7)continue;let[h,g]=(s-i)*-m+(l-a)*p>0?[-m,p]:[m,-p],_=c(s,l,u,d,h,g,.8*B);if(!_)continue;let v=1.6*B;h+g>0&&e.poly([..._,_[2]+h*v,_[3]+g*v,_[0]+h*v,_[1]+g*v],0,.24),e.line(_[0],_[1],_[2],_[3],U,H,1)}}for(let[t,r,i,a,o,l]of s){let s=c(t,r,i,a,o,l,.05*B);s&&pr(e,s[0],s[1],s[2],s[3],n)}for(let{seg:t,valley:r}of a){let[i,a,s,c]=t;r?e.line(i,a,s,c,W,H,1):pr(e,i,a,s,c,n,Math.abs(o(i,a)-o(s,c))>.05*B)}}function gr(e,t,n,r,i=0){let a=t.length/2,{ends:o,end:s}=j(t,r,i),c=I(t)>0,l=e.seed;for(let r=0;r<a;r++){let u=(r+1)%a,[d,f,p,m]=[t[r*2],t[r*2+1],t[u*2],t[u*2+1]],[h,g]=[s(r),s(u)];if(i>0&&h===2&&g===2){l+=Math.hypot(p-d,m-f)/B;continue}l=dr(e,h===g?[d,f,p,m,o[h],o[h+1]]:[d,f,p,m,o[g],o[g+1],o[h],o[h+1]],d,f,p,m,nr(d,f,p,m,c,n),l)}pr(e,o[0],o[1],o[2],o[3],n);for(let r=0;r<a;r++)pr(e,o[s(r)],o[s(r)+1],t[r*2],t[r*2+1],n,!0)}function _r(e,t,n,r,i,a,o,s){let c=e.length/2,[l,u]=[-s,s];for(let s=0;s<c&&l<u;s++){let[d,f]=[e[s*2],e[s*2+1]],[p,m]=[e[(s+1)%c*2]-d,e[(s+1)%c*2+1]-f],[h,g]=[-m,p];(a-d)*h+(o-f)*g<0&&([h,g]=[-h,-g]);let _=(t-d)*h+(n-f)*g,v=r*h+i*g;Math.abs(v)<1e-9?_<0&&(u=l):v>0?l=Math.max(l,-_/v):u=Math.min(u,-_/v)}return[l,u]}function vr(e,t,n,r){let{cx:i,cy:a,ux:o,uy:s,lo:c,hi:l,halfW:u,rx:d,ry:f}=N(t,r),[p,m]=[-s,o];if(!r){let r=e=>{let[n,r]=_r(t,d+o*e,f+s*e,p,m,i,a,4*u+l-c);return Math.max(0,r-n)},[h,g]=[r(c+.12*(l-c)),r(l-.12*(l-c))];if(Math.min(h,g)<.55*Math.max(h,g))return gr(e,t,n)}for(let r of[1,-1]){let i=dn(t,d,f,-r*p,-r*m);if(i.length<6)continue;let a=[];for(let t=0;t<i.length;t+=2){let[n,c]=[i[t]-d,i[t+1]-f];a.push(e.seed+(n*o+c*s)/B,(u-r*(n*p+c*m))/B,1)}e.face(i,a,z(n,rr(r*p,r*m)))}let[h,g]=_r(t,d,f,o,s,i,a,l-c+1);g>h&&pr(e,d+o*h,f+s*h,d+o*g,f+s*g,n);let _=t.length/2;for(let r=0;r<_;r++){let[c,l,u,d]=[t[r*2],t[r*2+1],t[(r+1)%_*2],t[(r+1)%_*2+1]],f=Math.hypot(u-c,d-l);if(f<1e-6||Math.abs((u-c)*o+(d-l)*s)>.6*f)continue;let[p,m]=[-(d-l)/f,(u-c)/f];(i-c)*p+(a-l)*m<0&&([p,m]=[-p,-m]);let h=.2*B;e.line(c+p*h,l+m*h,u+p*h,d+m*h,.3*B,z(n,1.18),.9),e.line(c,l,u,d,U,H,1)}}function yr(e,t){let n=e.length/2,r=I(e)>0?1:-1,i=t=>{let i=(t+1)%n,[a,o]=[e[i*2]-e[t*2],e[i*2+1]-e[t*2+1]],s=Math.hypot(a,o)||1;return[-r*o/s,r*a/s]},a=[];for(let r=0;r<n;r++){let[o,s]=i((r+n-1)%n),[c,l]=i(r),u=Math.max(.35,1+o*c+s*l);a.push(e[r*2]+t*(o+c)/u,e[r*2+1]+t*(s+l)/u)}return I(a)*r>.15*Math.abs(I(e))?a:null}function br(e,t,n){let r=t.length/2,{ux:i,uy:a,halfW:o}=N(t),s=Math.min(1.2*B,o*.3),[c,l]=[t[0],t[1]],u=(t,n)=>[e.seed+((t-c)*i+(n-l)*a)/B,(-(t-c)*a+(n-l)*i)/B],d=yr(t,s);if(!d){e.patch(t,u,z(n,1.02));return}let f=I(t)>0?1:-1;for(let i=0;i<r;i++){let a=(i+1)%r,[o,s,c,l]=[t[i*2],t[i*2+1],t[a*2],t[a*2+1]],u=Math.hypot(c-o,l-s)||1,p=(f*(l-s)-f*(c-o))/u/Math.SQRT2;e.poly([o,s,c,l,d[a*2],d[a*2+1],d[i*2],d[i*2+1]],z(n,p<-.3?1.28:p>.3?.86:1.1))}e.patch(d,u,z(n,1));let p=I(d)>0?1:-1;for(let t=0;t<r;t++){let[i,a,o,c]=[d[t*2],d[t*2+1],d[(t+1)%r*2],d[(t+1)%r*2+1]],l=Math.hypot(o-i,c-a);if(l<1e-6)continue;let[u,f]=[p*(c-a)/l,-p*(o-i)/l],m=-(u+f)/Math.SQRT2;if(m>.25){let t=s*1.7*m;e.poly([i,a,o,c,o-u*t,c-f*t,i-u*t,a-f*t],0,.3)}else if(m<-.25){let t=s*.3;e.poly([i,a,o,c,o-u*t,c-f*t,i-u*t,a-f*t],z(n,1.22),.6)}}e.outline(d,W,H),e.outline(t,U,H);let[m,h]=[0,-1];for(let e=0;e<r;e++){let[n,i,a,o]=[t[e*2],t[e*2+1],t[(e+1)%r*2],t[(e+1)%r*2+1]],s=Math.hypot(a-n,o-i);s>m&&s>96&&(f*(o-i)-f*(a-n))/s>.6&&([m,h]=[s,e])}if(h<0)return;let[g,_,v,y]=[t[h*2],t[h*2+1],t[(h+1)%r*2],t[(h+1)%r*2+1]],[b,x]=[(v-g)/m,(y-_)/m],[S,C]=[f*x,-f*b],w=m>640?2:1;for(let t=0;t<w;t++){let n=m*(t+1)/(w+1),[r,i]=[g+b*n,_+x*n],[a,o,c]=[.14*B,s,.5*B],l=[r-b*a-S*o,i-x*a-C*o,r+b*a-S*o,i+x*a-C*o,r+b*a+S*c,i+x*a+C*c,r-b*a+S*c,i-x*a+C*c];e.poly(l.map(e=>e+.2*B),0,.25),e.poly(l,9136970),e.outline(l,W,H)}}function K(e,t,n,r){let i=[];for(let a=0;a<r;a++)i.push(e+n*Math.cos(2*Math.PI*a/r),t+n*Math.sin(2*Math.PI*a/r));return i}var xr=11839115;function Sr(e,t,n,r,i){let a=e.mat===11;e.poly(K(t+r*.3,n+r*.3,r*1.08,28),0,.32);let o=K(t,n,r*1.14,28);e.poly(o,a?z(i,.94):xr),e.outline(o,W,H),e.outline(K(t,n,r*1.07,28),.768,z(a?i:xr,.8),.8);let s=-Math.SQRT1_2,[c,l]=[t,n];if(a){for(let[a,o]of[[1,.86],[.87,.98],[.56,1.07]]){let c=s*r*(1-a)*.8;e.poly(K(t+c,n+c,r*a,24),z(i,o))}e.outline(K(t,n,r,24),U,H),e.poly(K(c,l,Math.max(2,r*.09),8),H),e.poly(K(c-r*.015,l-r*.015,Math.max(1,r*.05),8),12097086);return}let u=e=>[t+r*Math.cos(2*Math.PI*e/16),n+r*Math.sin(2*Math.PI*e/16)];for(let[a,o]of[[1,.84],[.9,.95],[.68,1.05],[.36,1.15]]){let c=s*r*(1-a)*.8;e.poly(K(t+c,n+c,r*a,24),z(i,o))}let d=z(i,.7);for(let i of[.72,.44]){let[a,o]=[t+(c-t)*(1-i),n+(l-n)*(1-i)];e.outline(K(a,o,r*i,28),1.024,d,.75)}for(let t=0;t<16;t++){let[n]=[u(t)];e.line(n[0]+(c-n[0])*.03,n[1]+(l-n[1])*.03,c+(n[0]-c)*.12,l+(n[1]-l)*.12,(t%2?.012:.02)*64,d,.85)}e.outline(K(t,n,r,28),U,H),e.poly(K(c,l,Math.max(2,r*.09),8),H),e.poly(K(c-r*.015,l-r*.015,Math.max(1,r*.05),8),12097086)}function Cr(e,t,n){let r=e.code,i=e.mat===11;e.code=(i?11:8)+(r&-16),br(e,t,i?n:xr),e.code=r;for(let[r,i,a]of P(t,B))Sr(e,r,i,a/1.12,n)}function wr(e){return e.shape!==wn||e.cone||e.battlements||e.parts.length||!ne(e.pts)?null:te(e.pts)}var Tr=[null,null,null,null,null,null,10894892,null];function Er(e,t,n,r=null,i=!1){let a=t.length/2,[o,s]=[0,0];for(let e=0;e<a;e++)[o,s]=[o+t[e*2]/a,s+t[e*2+1]/a];let c=0;for(let e=0;e<a;e++)c+=Math.hypot(t[e*2]-o,t[e*2+1]-s)/a;for(let r=0;r<a;r++){let[i,c,l,u]=[t[r*2],t[r*2+1],t[(r+1)%a*2],t[(r+1)%a*2+1]],[d,f]=[(i+l)/2-o,(c+u)/2-s],p=-(d+f)/(Math.hypot(d,f)||1)/Math.SQRT2,m=z(n,p>.2?1.08:p>-.55?.98:.84);e.tri(e.vert(i,c,m,1),e.vert(l,u,m,1),e.vert(o,s,m,1))}let l=Math.max(c*.2,.9*B),u=(e,n)=>[o+(t[e%a*2]-o)*n,s+(t[e%a*2+1]-s)*n],d=z(n,.86);for(let t=0;t<a;t+=2){let[n,r]=u(t,l/c+.02),[i,a]=u(t,.97);e.line(n,r,i,a,1.28,d,1)}if(r!==null)for(let t=0;t<a;t++){let[n,i,a,o]=[u(t,.56),u(t+1,.56),u(t+1,.76),u(t,.76)];e.poly([...n,...i,...a,...o],r)}i&&(e.poly(K(o,s,l*2.6,16),z(n,.72)),e.poly(K(o,s,l*1.8,16),z(n,.55)));for(let t of[.52,.8]){let n=[];for(let e=0;e<a;e++)n.push(...u(e,t));e.outline(n,3.84,4865329)}let f=9071176;e.poly(K(o,s,l,16),f),e.poly(K(o,s,l*.7,16),3024930);let p=l*.78;e.line(o-p,s,o+p,s,1.92,f,1),e.line(o,s-p,o,s+p,1.92,f,1),e.outline(K(o,s,l,16),W,H)}function Dr(e,t,n,r){let i=t.length/2,{cx:a,cy:o,ux:s,uy:c,lo:l,hi:u,halfW:d,rx:f,ry:p}=N(t),[m,h]=[t[0],t[1]],g=(t,n)=>[e.seed+((t-m)*s+(n-h)*c)/B,(-(t-m)*c+(n-h)*s)/B],_=Math.min(.8*B,d*.28),v=yr(t,_);if(e.patch(t,g,n),v){let r=I(t)>0?1:-1;for(let a=0;a<i;a++){let o=(a+1)%i,[s,c,l,u]=[t[a*2],t[a*2+1],t[o*2],t[o*2+1]],d=Math.hypot(l-s,u-c)||1,f=(r*(u-c)-r*(l-s))/d/Math.SQRT2;e.poly([s,c,l,u,v[o*2],v[o*2+1],v[a*2],v[a*2+1]],z(n,f<-.3?1.12:f>.3?.8:.94),.85)}let[a,o]=[-c,s],m=a+o<0?1:-1,[h,g]=[l+_,u-_];if(g>h&&d>2*_){let t=e=>[f+s*h+a*e,p+c*h+o*e,f+s*g+a*e,p+c*g+o*e],[r,i]=[t(0),t(-m*(d-_))];e.poly([r[0],r[1],r[2],r[3],i[2],i[3],i[0],i[1]],0,.08),e.line(r[0],r[1],r[2],r[3],1.92,z(n,.82),.7)}}if(r){let t=Math.round(a*3.1)*73856093^Math.round(o*1.7)*19349663,n=()=>(t=Math.imul(t^t>>>15,739982445)+1831565813|0,((t^t>>>13)>>>0)/4294967296),r=Math.min(14,Math.max(3,Math.round((u-l)*d/(12*B*B))));for(let t=0;t<r;t++){let[r,i]=[l+_+n()*Math.max(0,u-l-2*_),(n()*2-1)*Math.max(0,d-_*1.5)],[a,o]=[f+s*r-c*i,p+c*r+s*i],m=(.5+n()*.4)*B;for(let n of[-.7,0,.7])e.line(a+n*m*.25,o,a+n*m*.7,o-m*(n===0?1.1:.8),1.92,t%2?7307074:6123064,1)}}else{let[n,r]=[-c,s],i=u-l,m=i>22*B?3:i>11*B?2:1;for(let u=0;u<m;u++){let h=l+i*(u+1)/(m+1),[g,_]=[f+s*h,p+c*h],[v,y]=_r(t,g,_,n,r,a,o,d*4);if(y-v<2*B)continue;let[b,x,S,C]=[g+n*(v+.3*B),_+r*(v+.3*B),g+n*(y-.3*B),_+r*(y-.3*B)];e.line(b,x,S,C,3.84,4865329,1);for(let[t,n]of[[b,x],[S,C]])e.poly(K(t+.15*B,n+.15*B,.55*B,8),0,.25),e.poly(K(t,n,.55*B,8),9406330),e.outline(K(t,n,.55*B,8),W,H)}}if(d>3*B){let[t,r]=[f+s*(l+(u-l)*.42),p+c*(l+(u-l)*.42)],i=.8*B,a=[t-s*i+c*i,r-c*i-s*i,t+s*i+c*i,r+c*i-s*i,t+s*i-c*i,r+c*i+s*i,t-s*i-c*i,r-c*i+s*i];e.poly(a,3024930),e.outline(a,W,H),e.poly([a[0],a[1],a[2],a[3],t+c*i*.2,r-s*i*.2],z(n,.85))}}function Or(e){let t=e.length/2,[n,r,i]=[0,0,0];for(let i=0;i<t;i++)[n,r]=[n+e[i*2]/t,r+e[i*2+1]/t];for(let a=0;a<t;a++)i+=Math.hypot(e[a*2]-n,e[a*2+1]-r)/t;return i}var kr=13*B,Ar=[Be[0],Be[1],Be[3],Be[6],Be[4]];function jr(e,t,n){let r=t.length/2,[i,a]=[0,0];for(let e=0;e<r;e++)[i,a]=[i+t[e*2]/r,a+t[e*2+1]/r];let o=Or(t),s=Math.max(1,Math.round(r/12));for(let o=0;o<r;o++){let[c,l,u,d]=[t[o*2],t[o*2+1],t[(o+1)%r*2],t[(o+1)%r*2+1]],[f,p]=[(c+u)/2-i,(l+d)/2-a],m=-(f+p)/(Math.hypot(f,p)||1)/Math.SQRT2,h=Math.floor(o/s)%2?.93:1,g=z(n,(m>.2?1.08:m>-.55?.98:.84)*h);e.tri(e.vert(c,l,g,1),e.vert(u,d,g,1),e.vert(i,a,g,1))}let c=Math.max(o*.17,2.2*B),l=(e,n)=>[i+(t[e%r*2]-i)*n,a+(t[e%r*2+1]-a)*n],u=e=>{let t=[];for(let n=0;n<r;n++)t.push(...l(n,e));return t};for(let t=0;t<r;t++)e.poly([...l(t,.84),...l(t+1,.84),...l(t+1,1),...l(t,1)],z(n,.82)),e.poly([...l(t,.88),...l(t+1,.88),...l(t+1,.94),...l(t,.94)],10108204);let d=z(n,.72);for(let t=0;t<r;t++){let[r,i]=l(t,c/o+.03),[a,u]=l(t,.84);e.line(r,i,a,u,(t%s?.035:.06)*64,t%s?d:z(n,.6),1)}for(let t=0;t<r;t+=s){let[n,r]=l(t,.8),[i,a]=l(t,1);e.line(n,r,i,a,4.48,4865329,1)}for(let t of[.44,.7,.84])e.outline(u(t),(t===.84?.05:.08)*64,4865329);e.poly(K(i,a,c*1.7,20),z(n,.78));let f=9071176;e.poly(K(i,a,c,20),f),e.poly(K(i,a,c*.74,20),3024930);for(let t=0;t<8;t++){let n=t/8*Math.PI,[r,o]=[Math.cos(n)*c*.8,Math.sin(n)*c*.8];e.line(i-r,a-o,i+r,a+o,2.56,f,1)}let p=[];for(let e=0;e<=10;e++){let t=Math.PI*.25+e/10*Math.PI;p.push(i+Math.cos(t)*c*.98,a+Math.sin(t)*c*.98)}e.poly(p,z(n,.9)),e.outline(p,W,H),e.outline(K(i,a,c,20),U,H)}function Mr(e,t,n){let r=t.length/2,[i,a]=[0,0];for(let e=0;e<r;e++)[i,a]=[i+t[e*2]/r,a+t[e*2+1]/r];let[o,s]=[(t[0]+t[2])/2,(t[1]+t[3])/2],c=Math.hypot(o-i,s-a)||1,[l,u]=[(o-i)/c,(s-a)/c],[d,f]=[-u,l],p=c>kr,m=p?Math.min(2.6,1.3+(c-kr)/(9*B)):1+Math.max(0,c-15*B)/(20*B),[h,g,_]=[1.6*B*m,1.1*B*m,1.4*B*m],v=(e,t)=>[o+d*e+l*t,s+f*e+u*t],y=[...v(-h,-_),...v(h,-_),...v(h,g),...v(-h,g)];p&&e.poly([...v(-h,-_+.6*B),...v(h+.6*B,-_+.6*B),...v(h+.6*B,g+.6*B),...v(-h,g+.6*B)],0,.25),e.poly(y,z(n,.9)),p&&e.poly([...v(-h*.72,-_*.3),...v(h*.72,-_*.3),...v(h*.72,g),...v(-h*.72,g)],12884538),e.poly([...v(-h*.6,-_*.2),...v(h*.6,-_*.2),...v(h*.6,g),...v(-h*.6,g)],9062962),p&&e.line(...v(0,-_*.2),...v(0,g),2.56,4860442,1),e.outline(y,p?U:W,H)}function Nr(e){let t=[.2,.8,.35,.65,.5],n=e.plan;if(!n)return t[0];let{ux:r,uy:i,lo:a,hi:o,rx:s,ry:c}=N(e.pts);return t.find(e=>{let t=a+(o-a)*e,[l,u]=[(s+r*t-n.o[0])/64,(c+i*t-n.o[1])/64],[d,f]=[l*n.u[0]+u*n.u[1],u*n.u[0]-l*n.u[1]];return n.items.every(e=>d<e.x-.35||d>e.x+e.w+.35||f<e.y-.35||f>e.y+e.h+.35)})??t[0]}function Pr(e,t,n,r=2235931){let{ux:i,uy:a,lo:o,hi:s,halfW:c,rx:l,ry:u}=N(t),d=o+(s-o)*n,[f,p]=[l+i*d,u+a*d],m=Math.min(4.5*B,c*1.2+B),[h,g]=[f+.5*B,p+.5*B],_=K(h,g,m,12),v=[];for(let e=0;e<_.length;e+=2)v.push((_[e]-h)/m,(_[e+1]-g)/m,1);e.face(_,v,r,1,12);let y=(e,t=0)=>[f-i*e+a*e+t,p-a*e-i*e+t,f+i*e+a*e+t,p+a*e-i*e+t,f+i*e-a*e+t,p+a*e+i*e+t,f-i*e-a*e+t,p-a*e+i*e+t];e.poly(y(.9*B,.6*B),0,.3),e.poly(y(.9*B),9406330),e.outline(y(.9*B),W,H),e.poly(y(.45*B),1972758)}function Fr(e,t,n){let[r,i]=[e.mat,e.code];[e.mat,e.code]=[t,t+(i>=0?i&-16:0)],n(),[e.mat,e.code]=[r,i]}var Ir=16,Lr=64/5,Rr=16384,zr=409.6,Br=4;function Vr(e,t,n){let r=e.length/2,[i,a]=[1/0,-1/0];for(let t=0;t<r;t++)i=Math.min(i,e[t*2+1]),a=Math.max(a,e[t*2+1]);let o=[];for(let s=Math.max(0,Math.ceil(i/Ir-.5));s<t&&(s+.5)*Ir<=a;s++){let i=(s+.5)*Ir;o.length=0;for(let t=0,n=r-1;t<r;n=t++){let[r,a]=[e[n*2+1],e[t*2+1]];r>i!=a>i&&o.push(e[n*2]+(i-r)/(a-r)*(e[t*2]-e[n*2]))}o.length>2?o.sort((e,t)=>e-t):o[0]>o[1]&&o.reverse();for(let e=0;e+1<o.length;e+=2){let r=Math.max(0,Math.ceil(o[e]/Ir-.5)),i=Math.min(t,Math.ceil(o[e+1]/Ir-.5));if(r<i&&!n(s,r,i))return!1}}return!0}function Hr(e,t,n,r,i,a,o,s){if(Math.abs((i-n)*(s-r)-(o-n)*(a-r))<zr)return;let c=0;a<r&&(c=n,n=i,i=c,c=r,r=a,a=c),s<r&&(c=n,n=o,o=c,c=r,r=s,s=c),s<a&&(c=i,i=o,o=c,c=a,a=s,s=c);let l=Math.min(t-1,Math.ceil(s/Ir-.5)-1),u=(o-n)/(s-r),d=(i-n)/(a-r),f=(o-i)/(s-a);for(let o=Math.max(0,Math.ceil(r/Ir-.5));o<=l;o++){let s=(o+.5)*Ir,c=n+(s-r)*u,l=s<a?n+(s-r)*d:i+(s-a)*f,p=o*t+Math.max(0,Math.ceil((c<l?c:l)/Ir-.5)),m=o*t+Math.min(t,Math.ceil((c<l?l:c)/Ir-.5));for(let t=p;t<m;t++)e[t]=1}}function Ur(e,t){let n=e.length/2,r=I(e)>0?1:-1,i=[];for(let a=0;a<n;a++){let o=(a+1)%n,[s,c]=[e[o*2]-e[a*2],e[o*2+1]-e[a*2+1]],l=Math.hypot(s,c);if(l<.001)return null;i.push([e[a*2]-r*c/l*t,e[a*2+1]+r*s/l*t,s/l,c/l])}let a=[];for(let e=0;e<n;e++){let[t,r,o,s]=i[(e+n-1)%n],[c,l,u,d]=i[e],f=o*d-s*u;if(Math.abs(f)<.02){if(o*u+s*d<0)return null;a.push(c,l);continue}let p=((c-t)*d-(l-r)*u)/f;a.push(t+o*p,r+s*p)}for(let e=0;e<n;e++){let t=(e+1)%n;if((a[t*2]-a[e*2])*i[e][2]+(a[t*2+1]-a[e*2+1])*i[e][3]<=0)return null}return a}function Wr(e,t,n){let r=e;for(let[e,i,a]of[[0,1,t],[0,-1,n],[1,1,t],[1,-1,n]]){let t=[],n=r.length/2;for(let o=0,s=n-1;o<n;s=o++){let[n,c]=[i*(r[s*2+e]-a),i*(r[o*2+e]-a)];if(n>=0!=c>=0){let e=n/(n-c);t.push(r[s*2]+e*(r[o*2]-r[s*2]),r[s*2+1]+e*(r[o*2+1]-r[s*2+1]))}c>=0&&t.push(r[o*2],r[o*2+1])}r=t}return r}function Gr(e,t,n){if(!t)return null;let r=Math.round(n/Ir),i=new Uint8Array(r*r),{pos:a,color:o,roof:s,index:c}=t;for(let e=0;e<c.length;e+=3){let[t,n,l]=[c[e],c[e+1],c[e+2]],u=s[t*4+2];o[t*4+3]<1||u<-1.5||u>=0&&(Math.round(u)&15)==12||o[n*4+3]<1||o[l*4+3]<1||Hr(i,r,a[t*2],a[t*2+1],a[n*2],a[n*2+1],a[l*2],a[l*2+1])}let l=[0,0,n,0,n,n,0,n],u=[],d=e=>{let t=.13*(u.length*5%16),[a,o]=[Ur(e,Lr/2),Ur(e,Lr+t)];if(!a||!o)return!1;if(o.some(e=>e<Br||e>n-Br)){if(!ne(e))return!1;[a,o]=[Wr(a,0,n),Wr(o,Br+t,n-Br-t)]}if(o.length<6||Math.abs(I(o))<Rr||!Vr(a,r,(e,t,n)=>{for(let a=e*r+t;a<e*r+n;a++)if(i[a]!==1)return!1;return!0}))return!1;Vr(o,r,(e,t,n)=>!!i.fill(2,e*r+t,e*r+n)),u.push(l.length/2);for(let e of o)l.push(e);return!0};for(let t of e){if(t.battlements||t.pts.length<6||d(t.pts))continue;let e=cr(t)??(ne(t.pts)?[]:ie(t.pts));for(let t of e)t.length>=6&&d(t)}if(!u.length)return null;let f=Me(l,u);return Ae(l,u,2,f)>1e-6?null:{pos:Float32Array.from(l,e=>e/n),index:Uint32Array.from(f)}}var Kr=new WeakMap;function qr(e,t,n){let r=Kr.get(e);if(r!==void 0)return r;if(r=null,e.floor&&e.floor.length===t*n){let i=new Float32Array(t*n);for(let t=0;t<i.length;t++)i[t]=(e.floor.charCodeAt(t)-48)/2;let a=new Uint8Array(t*n);for(let t of e.ramps??[])a[t]=1;r={nx:t,ny:n,ft:i,ramp:a}}return Kr.set(e,r),r}function Jr(e,t,n){let r=e.ft[n]-e.ft[t];return Math.abs(r)>3&&!e.ramp[t]&&!e.ramp[n]?r:0}var Yr=(e,t,n)=>e.cells[t]>=0&&e.cells[n]>=0&&(e.natural||e.cells[t]===e.cells[n]||Xr(e.rooms[e.cells[t]].kind,e.rooms[e.cells[n]].kind)),Xr=(e,t)=>e===`arena floor`&&t===`stands`||e===`stands`&&t===`arena floor`;function Zr(e,t,n,r){let{nx:i,ny:a}=e,o=r*i+n,s=0;for(let[c,l]of[[-1,0],[1,0],[0,-1],[0,1]]){let[u,d]=[n+c,r+l];u<0||d<0||u>=i||d>=a||!Yr(t,o,d*i+u)||(s=Math.max(s,-Jr(e,o,d*i+u)))}return s}function Qr(e,t,n){let r=t.cells[n];if(r<0)return 0;let i=t.rooms[r]?.raise_ft??0;return!e.ramp[n]&&e.ft[n]-i<=3?i:e.ft[n]}function $r(e,t){let{nx:n,ny:r}=e,i=new Float32Array((n+1)*r),a=new Float32Array(n*(r+1));for(let o=0;o<r;o++)for(let r=0;r<n;r++){let s=o*n+r;r>0&&Yr(t,s-1,s)&&!e.ramp[s-1]&&!e.ramp[s]&&(i[o*(n+1)+r]=e.ft[s]-e.ft[s-1]),o>0&&Yr(t,s-n,s)&&!e.ramp[s-n]&&!e.ramp[s]&&(a[o*n+r]=e.ft[s]-e.ft[s-n])}return{v:i,h:a}}function ei(e,t,n,r,i){let a=qr(e,t,n),o=i*t+r;return a?a.ft[o]:e.rooms[e.cells[o]]?.raise_ft??0}function ti(e,t,n,r,i){let a=qr(e,t,n),o=a?Zr(a,e,r,i):0;return o<5?null:{cover:`${o>=10?`three-quarters`:`half`} cover from below`,note:`ledge, ${o} ft drop`}}var ni=e=>!!e&&e.startsWith(`hidden`),ri=new Set([`water_deep`,`chasm`]),ii=new Set([`rope_bridge`,`stone_bridge`,`stepping_stone`]);function ai(e,t,n,r){let i=e.levels[t],{nx:a,ny:o}=e,s=new Uint8Array(a*o);for(let e=0;e<a*o;e++){let t=i.cells[e]<0?null:i.rooms[i.cells[e]].kind;t===null||t===`roof`?s[e]=11:t===`open to below`&&(s[e]=2)}let c=new Uint8Array(a*o);i.furniture.forEach((e,t)=>{let n=e.blocks_move&&ri.has(e.kind),i=0;if(e.blocks_move&&!n&&(i|=2),n)for(let t=e.y;t<e.y+e.h&&t<o;t++)for(let n=e.x;n<e.x+e.w&&n<a;n++)c[t*a+n]=1;e.blocks_move&&e.height_ft>=6&&(i|=1),!e.blocks_move&&!(e.hazard&&ni(e.hazard)&&!r?.(t))&&(e.height_ft>=1||e.hazard)&&(i|=4);for(let t=e.y;t<e.y+e.h&&t<o;t++)for(let n=e.x;n<e.x+e.w&&n<a;n++)s[t*a+n]|=i});for(let e of i.furniture)if(ii.has(e.kind))for(let t=e.y;t<e.y+e.h&&t<o;t++)for(let n=e.x;n<e.x+e.w&&n<a;n++)c[t*a+n]=0;for(let e=0;e<c.length;e++)c[e]&&(s[e]|=2);let l=qr(i,a,o),u=l?new Float32Array(a*o):null;if(l&&u)for(let e=0;e<a*o;e++){if(i.cells[e]<0)continue;u[e]=Qr(l,i,e);let[t,n]=[e%a,Math.floor(e/a)],r=t=>i.cells[t]>=0&&(i.natural||i.cells[t]===i.cells[e])&&l.ft[e]-l.ft[t]>0&&l.ft[e]-l.ft[t]<=3;(l.ramp[e]||t>0&&r(e-1)||t+1<a&&r(e+1)||n>0&&r(e-a)||n+1<o&&r(e+a))&&(s[e]|=4)}let d=(e,t)=>u&&e>=0&&t>=0&&e<a&&t<o?u[t*a+e]:NaN;for(let e of i.furniture)e.kind===`winder`&&e.x<a&&e.y<o&&(s[e.y*a+e.x]|=4);if(i.has_stairs&&!/^[uwky]:/.test(e.id)){let[t,n,r,i]=e.stairs;for(let e=n;e<n+i;e++)for(let n=t;n<t+r;n++)n<a&&e<o&&(s[e*a+n]|=4)}let f=new Uint8Array((a+1)*o),p=new Uint8Array(a*(o+1)),m=(e,t,n=1)=>{if(e[0]===t[0]){let r=Math.round(e[0]);for(let i=Math.round(Math.min(e[1],t[1]));i<Math.round(Math.max(e[1],t[1]));i++)i>=0&&i<o&&r>=0&&r<=a&&(f[i*(a+1)+r]||=n)}else{let r=Math.round(e[1]);for(let i=Math.round(Math.min(e[0],t[0]));i<Math.round(Math.max(e[0],t[0]));i++)i>=0&&i<a&&r>=0&&r<=o&&(p[r*a+i]||=n)}};for(let e of i.walls)!e.rail&&!e.arcade&&m(e.a,e.b);i.doors.forEach((e,t)=>e.kind!==`arch`&&n(t)&&m(e.a,e.b,e.kind===`portcullis`?2:1));let[h,g]=[a+4,o+4],_=new Uint8Array(h*g),v=(e,t)=>e>=0&&t>=0&&e<a&&t<o&&i.cells[t*a+e]>=0,y=(e,t)=>{let n=e[0]===t[0],[r,i,s]=n?[Math.round(e[0]),Math.round(Math.min(e[1],t[1])),Math.round(Math.max(e[1],t[1]))]:[Math.round(e[1]),Math.round(Math.min(e[0],t[0])),Math.round(Math.max(e[0],t[0]))];for(let e=i;e<s;e++){let[t,i,s,c]=n?[r-1,e,r,e]:[e,r-1,e,r],l=!v(t,i),[u,d]=l?[t,i]:v(s,c)?[NaN,NaN]:[s,c];if(Number.isNaN(u))continue;let[f,p]=n?[l?-1:1,0]:[0,l?-1:1];for(let e=0;e<2;e++){let[t,n]=[u+f*e,d+p*e];t>=-2&&n>=-2&&t<a+2&&n<o+2&&!v(t,n)&&(_[(n+2)*h+t+2]=1)}}};for(let e of i.doors)e.kind===`arch`&&y(e.a,e.b);for(let e of i.walls)e.arcade&&y(e.a,e.b);let b=_.some(e=>e===1),x=(e,t)=>e>=-2&&t>=-2&&e<a+2&&t<o+2&&_[(t+2)*h+e+2]?0:e<0||t<0||e>=a||t>=o?11:s[t*a+e];return{flags:x,elev:d,fill:(e,t,n,r,i,a)=>{a.fill(NaN);for(let a=0;a<r;a++)for(let r=0;r<n;r++)i[a*n+r]=x(e+r,t+a);if(u)for(let i=0;i<r;i++)for(let r=0;r<n;r++)a[i*n+r]=d(e+r,t+i)},wallW:(e,t)=>e>=0&&e<=a&&t>=0&&t<o&&f[t*(a+1)+e]===1,wallN:(e,t)=>e>=0&&e<a&&t>=0&&t<=o&&p[t*a+e]===1,barW:(e,t)=>e>=0&&e<=a&&t>=0&&t<o&&f[t*(a+1)+e]===2,barN:(e,t)=>e>=0&&e<a&&t>=0&&t<=o&&p[t*a+e]===2,bounds:b?[-2,-2,a+2,o+2]:[0,0,a,o]}}var oi=(e,t,n)=>{let[r,i]=[t-e.x0,n-e.y0];return r>=0&&i>=0&&r<e.w&&i<e.h&&e.bits[i*e.w+r]>0};function si(e,t,n,r,i){let a={x0:t,y0:n,w:r,h:i,flags:new Uint8Array(r*i),elev:new Float32Array(r*i),wv:new Uint8Array((r+1)*i),wh:new Uint8Array(r*(i+1))};if(e.fill)e.fill(t,n,r,i,a.flags,a.elev);else for(let o=0;o<i;o++)for(let i=0;i<r;i++)a.flags[o*r+i]=e.flags(t+i,n+o),a.elev[o*r+i]=e.elev(t+i,n+o);if(e.noWalls)return a;for(let o=0;o<i;o++)for(let i=0;i<=r;i++)a.wv[o*(r+1)+i]=+!!e.wallW(t+i,n+o);for(let o=0;o<=i;o++)for(let i=0;i<r;i++)a.wh[o*r+i]=+!!e.wallN(t+i,n+o);return a}function ci(e,t,n){let{w:r,h:i,flags:a,elev:o,wv:s,wh:c}=e,l=t.x-e.x0,u=t.y-e.y0,d=t.range,f=Math.floor(l),p=Math.floor(u);if(f<0||p<0||f>=r||p>=i)return;n[p*r+f]=1;let m=o[p*r+f],h=Number.isNaN(m)?NaN:m+t.above,g=Math.max(240,Math.ceil(2*Math.PI*d*1.6));for(let e=0;e<g;e++){let t=(e+.5)/g*Math.PI*2,m=Math.cos(t),_=Math.sin(t),v=f,y=p,b=m>0?1:-1,x=_>0?1:-1,S=Math.abs(1/m),C=Math.abs(1/_),w=Math.abs(m)<1e-12?1/0:(m>0?v+1-l:l-v)*S,T=Math.abs(_)<1e-12?1/0:(_>0?y+1-u:u-y)*C,E=-1/0;for(;;){let e;if(w<T){if(e=w,s[y*(r+1)+(b>0?v+1:v)])break;v+=b,w+=S}else{if(e=T,c[(x>0?y+1:y)*r+v])break;y+=x,T+=C}if(e>d||v<0||y<0||v>=r||y>=i)break;let t=y*r+v,l=a[t];if(l&16)break;let u=!0;if(!Number.isNaN(h)){let n=o[t];if(!Number.isNaN(n)){let t=(n-h)/(e+.5);u=t>=E-.04,t>E&&(E=t)}}if(u&&(n[t]=1),l&9)break}}}function li(e,t,n,r){let i=(e,t)=>e>=r.x0&&t>=r.y0&&e<r.x0+r.w&&t<r.y0+r.h?(t-r.y0)*r.w+(e-r.x0):-1;for(let a of e.furniture){if(a.kind!==`niche`||!r.bits[i(a.x,a.y)])continue;let o=a.back===void 0?[[0,-1],[-1,0],[1,0],[0,1]]:[[[0,-1],[1,0],[0,1],[-1,0]][a.back]];for(let[s,c]of o){let[o,l]=[a.x+s,a.y+c];if(o>=0&&l>=0&&o<t&&l<n&&e.cells[l*t+o]>=0)continue;let u=i(o,l);u>=0&&(r.bits[u]=1);break}}}var ui=2048;function di(e,t,n,r,i,a=!1){let o=i??(t.length?[t[0].x,t[0].y]:[0,0]),s=e=>Math.max(Math.abs(e.x-o[0]),Math.abs(e.y-o[1]));(e=>{let[t,n,r,i]=[1/0,1/0,-1/0,-1/0];for(let a of e)[t,n,r,i]=[Math.min(t,a.x-a.range),Math.min(n,a.y-a.range),Math.max(r,a.x+a.range),Math.max(i,a.y+a.range)];return(r-t)*(i-n)>ui*ui||!Number.isFinite(r-t)})(t)&&(t=t.filter(e=>Number.isFinite(e.x)&&Number.isFinite(e.y)&&s(e)<=ui/2));let[c,l,u,d]=[1/0,1/0,-1/0,-1/0];for(let e of t)c=Math.min(c,Math.floor(e.x-e.range)),l=Math.min(l,Math.floor(e.y-e.range)),u=Math.max(u,Math.ceil(e.x+e.range),Math.floor(e.x)+1),d=Math.max(d,Math.ceil(e.y+e.range),Math.floor(e.y)+1);let f=e.bounds;if(f&&([c,l,u,d]=[Math.max(c,f[0]),Math.max(l,f[1]),Math.min(u,f[2]),Math.min(d,f[3])]),t.length&&(u-c)*(d-l)>ui*ui){let e=ui/2;[c,l,u,d]=[Math.max(c,Math.floor(o[0]-e)),Math.max(l,Math.floor(o[1]-e)),Math.min(u,Math.ceil(o[0]+e)),Math.min(d,Math.ceil(o[1]+e))]}if(!t.length||u<=c||d<=l)return{x0:0,y0:0,w:0,h:0,bits:new Uint8Array};let[p,m]=[u-c,d-l],h=new Uint8Array(p*m);if(a){for(let e of t){let t=e.range*e.range+e.range,[n,r]=[Math.floor(e.x),Math.floor(e.y)];for(let n=Math.max(l,Math.floor(e.y-e.range));n<Math.min(d,Math.ceil(e.y+e.range));n++){let r=n+.5-e.y;for(let i=Math.max(c,Math.floor(e.x-e.range));i<Math.min(u,Math.ceil(e.x+e.range));i++){let a=i+.5-e.x;a*a+r*r<=t&&(h[(n-l)*p+(i-c)]=1)}}n>=c&&n<u&&r>=l&&r<d&&(h[(r-l)*p+(n-c)]=1)}return{x0:c,y0:l,w:p,h:m,bits:h}}let g=si(e,c,l,p,m),_=null;if(r){_=new Uint8Array(p*m);for(let e of n)ci(g,e,_)}let v=new Uint8Array(p*m);for(let e of t){v.fill(0),ci(g,e,v);for(let e=0;e<p*m;e++)v[e]&&(!_||_[e])&&(h[e]=1);if(_){let t=(e.size??1)/2,[n,r]=[Math.min(Math.floor(e.x),Math.floor(e.x-t+1e-6)),Math.min(Math.floor(e.y),Math.floor(e.y-t+1e-6))],[i,a]=[Math.max(n+1,Math.ceil(e.x+t-1e-6)),Math.max(r+1,Math.ceil(e.y+t-1e-6))];for(let e=Math.max(r,l);e<Math.min(a,d);e++)for(let t=Math.max(n,c);t<Math.min(i,u);t++)h[(e-l)*p+(t-c)]=1}}return{x0:c,y0:l,w:p,h:m,bits:h}}function fi(e,t,n){let[r,i]=[Math.abs(e),Math.abs(t)];switch(n){case`chebyshev`:return Math.max(r,i);case`alternating`:return Math.max(r,i)+Math.floor(Math.min(r,i)/2);case`euclidean`:return Math.hypot(r,i);case`manhattan`:return r+i}}var pi={ft:[5280,`mi`],feet:[5280,`mi`],foot:[5280,`mi`],yd:[1760,`mi`],yds:[1760,`mi`],m:[1e3,`km`],meters:[1e3,`km`],metres:[1e3,`km`]};function mi(e,t){let n=e*t.scale,r=t.unit,i=pi[r.toLowerCase()];return i&&n>=i[0]&&([n,r]=[n/i[0],i[1]]),`${(n>=100?Math.round(n):Math.round(n*10)/10).toLocaleString()}${r?` ${r}`:``}`}function hi(e,t,n){let r=mi(e,n),i=t===null?0:Math.abs(t)/5;return i<1?r:`${r}\n${t>0?`↑`:`↓`} ${mi(i,n)}`}function gi(e,t,n){let[r,i]=[0,0];for(let a=1;a<e.length;a++){let[o,s]=e[a];t.flags(o,s)&4&&i++;let[c,l]=e[a-1];n&&o>=0&&s>=0&&c>=0&&l>=0&&o<n.nx&&c<n.nx&&s<n.ny&&l<n.ny&&(r+=Math.max(0,Jr(n,l*n.nx+c,s*n.nx+o)))}return[r>0?`climb ${r} ft`:``,i>0?`${i} difficult square${i===1?``:`s`}`:``].filter(Boolean).join(` · `)}function _i(e,t,n){let[r,i]=[Math.abs(t[0]-e[0]),Math.abs(t[1]-e[1])],a=[],[o,s]=[Math.floor(e[0]),Math.floor(e[1])],[c,l]=[Math.floor(t[0]),Math.floor(t[1])],[u,d]=[Math.abs(c-o),Math.abs(l-s)],[f,p]=[Math.sign(c-o),Math.sign(l-s)],m=u-d;for(let e=u+d+2;e>0&&(a.push([o,s]),o!==c||s!==l);e--){let e=2*m;e>-d&&(m-=d,o+=f),e<u&&(m+=u,s+=p)}return{squares:a,dist:fi(r,i,n.measure)}}function vi(e){let t=Math.hypot(e.dx,e.dy);switch(e.kind){case`circle`:{let e=[];for(let n=0;n<64;n++)e.push(Math.cos(n/64*Math.PI*2)*t,Math.sin(n/64*Math.PI*2)*t);return e}case`rect`:return[0,0,e.dx,0,e.dx,e.dy,0,e.dy];case`line`:return[0,0,e.dx,e.dy];case`cone`:{if(t<1e-6)return[];let n=Math.atan2(e.dy,e.dx),r=Math.atan(.5),i=[0,0];for(let e=0;e<=16;e++){let a=n-r+2*r*e/16;i.push(Math.cos(a)*t,Math.sin(a)*t)}return i}}}function yi(e,t){let n=Math.hypot(e.dx,e.dy);return e.kind===`circle`?`${mi(n,t)} radius`:e.kind===`rect`?`${mi(Math.abs(e.dx),t)} × ${mi(Math.abs(e.dy),t)}`:mi(n,t)}function bi(e,t){let n=[];for(let r=0;r<e.length;r+=2){let i=1/0;for(let n of t)i=Math.min(i,Math.max(Math.abs(e[r]-n.x),Math.abs(e[r+1]-n.y))-n.range);i<=8&&n.push({d:i,e:{x:e[r],y:e[r+1],above:2,range:8}})}return n.sort((e,t)=>e.d-t.d),n.slice(0,48).map(e=>e.e)}var xi=15;function Si(e){let t=[];for(let n=4;n<e.length;n+=2)t.push({x:e[n]&255,y:e[n]>>8,what:e[n+1]&15,w:e[n+1]>>4&15,h:e[n+1]>>8&15,v:e[n+1]>>12});return{o:[e[0]*64,e[1]*64],u:[e[2],e[3]],items:t}}var Ci=(e,t)=>Math.imul(Math.round(e*4),73856093)^Math.imul(Math.round(t*4),19349663);function wi(e,t,n,r){let i=t&15;return{battlements:(e&3)==1,cone:(e&3)==2,tint:(e>>2&7)-1,material:i,shape:n&15,smoke:!!(n&16),mark:e>>5,front:t>>4&7,shade:n>>5,yurt:!!(t&128)&&(i!==2||(n&15)==5),barrel:!!(t&128)&&i===2&&(n&15)!=5,wear:r}}var Ti=1e3;function Ei(e,t){let n=e[t-1];return n?.id===t?n:e.find(e=>e.id===t)}function Di(e,t,n){return e>=1e3?n[e-Ti]:Ei(t,e)}var Oi=new Float32Array(1),ki=new Uint32Array(Oi.buffer);function Ai(e){Oi[0]=e;let t=ki[0],n=t>>>16&32768,r=(t>>>23&255)-127+15,i=t&8388607;if(r<=0)return r<-10?n:(i=(i|8388608)>>>1-r,n|i+4096>>>13);if(r>=31)return n|31744;let a=n|r<<10|i>>>13;return i&4096?a+1:a}function ji(e){let t=e>>10&31,n=e&1023,r=t===0?n*2**-24:t===31?n?NaN:1/0:(1+n/1024)*2**(t-15);return e&32768?-r:r}function Mi(e,t,n,r){let i=16384,a=16900,o=new DataView(e),s=o.getUint32(16,!0),c=o.getUint32(20,!0),l=o.getFloat32(24,!0),u=o.getUint32(28,!0),d=new Float32Array(e,32,a),f=new Int16Array(e,67632,i),p=new Uint8Array(e,100400,i),m=new Uint8Array(e,116784,i),h=new Float32Array(e,133168,a),g=200768,_=1/0,v=-1/0;for(let e=0;e<a;e++)d[e]<_&&(_=d[e]),d[e]>v&&(v=d[e]);let y=(_+v)/2,b=new Uint8Array(e,g+s*20,a),x=new Uint8Array(e,g+s*20+a,a),S=new Uint16Array(e.slice(g+s*20+2*a,g+s*20+2*a+i*2)),C=[],w=[],T=[],E=null,D=null,O=null,k=null,A=null;{let r=g+s*20+2*a+i*2,c=o.getUint32(r,!0);r+=4;for(let e=0;e<c;e++){let i=o.getUint8(r),a=o.getUint8(r+1),s=o.getUint8(r+2),c=o.getUint8(r+3),l=c===255?0:(c&63)*64,u=c===255?0:c>>6,d=o.getUint8(r+4),f=o.getUint8(r+5),p=o.getUint8(r+6);r+=7;let m=[],h=i?Ci(t*128+o.getFloat32(r,!0),n*128+o.getFloat32(r+4,!0)):e;for(let e=0;e<i;e++)m.push(o.getFloat32(r,!0)*64,o.getFloat32(r+4,!0)*64),r+=8;let g=[],_;if(c===255){let e=o.getUint8(r);r+=1;for(let t=0;t<e;t++){let[e,t]=[o.getUint8(r),o.getUint8(r+1)];if(r+=2,e===xi){_=Si(Array.from({length:t*2},(e,t)=>o.getFloat32(r+t*4,!0))),r+=t*8;continue}let n=[];for(let e=0;e<t;e++)n.push(o.getFloat32(r,!0)*64,o.getFloat32(r+4,!0)*64),r+=8;g.push({kind:e&15,top:e>>4,pts:n})}}C.push({pts:m,floors:a,tower:l,top:u,...wi(s,d,f,p),idx:h,parts:g,plan:_})}let l=r+4<=e.byteLength?o.getUint32(r,!0):0;r+=4;for(let e=0;e<l;e++){let e=o.getUint8(r),t=o.getUint8(r+1),n=o.getFloat32(r+4,!0)*64;r+=8;let i=[];for(let e=0;e<t;e++)i.push(o.getFloat32(r,!0)*64,o.getFloat32(r+4,!0)*64),r+=8;w.push({kind:e,size:n,pts:i})}r+i*2<=e.byteLength&&(E=new Uint8Array(e.slice(r,r+i*2))),r+=i*2;let u=r+4<=e.byteLength?o.getUint32(r,!0):0;r+=4,(u===i||u===2*i)&&r+u<=e.byteLength&&(D=new Uint8Array(e.slice(r,r+i))),D&&u===2*i&&(O=new Uint8Array(e.slice(r+i,r+2*i))),u<=2*i&&(r+=u);let d=r+4<=e.byteLength?o.getUint32(r,!0):0;r+=4,d===19044&&r+d*2<=e.byteLength&&(k=new Uint8Array(e.slice(r,r+d*2))),r+=d*2;let f=r+4<=e.byteLength?o.getUint32(r,!0):0;r+=4;for(let t=0;t<f;t++){let t=o.getUint8(r),n=o.getUint8(r+1),i=o.getUint8(r+2),a=o.getFloat32(r+4,!0),s=o.getFloat32(r+8,!0),c=String.fromCharCode(...new Uint8Array(e,r+12,t));r+=12+t,T.push({asset:c,cover:n,radius:a,height_ft:s,blocks_move:!!(i&1),blocks_sight:!!(i&2),difficult:!!(i&4)})}e.byteLength-r===1040&&(A=new Uint8Array(e,r,1040))}let j=Float32Array.from(h);for(let e=0;e<a;e++){if(h[e]>d[e])continue;let[t,n]=[e%130,Math.floor(e/130)],r=-1/0;for(let e=0;e<9;e++){let[i,a]=[t+e%3-1,n+Math.floor(e/3)-1];if(i<0||a<0||i>=130||a>=130)continue;let o=a*130+i;h[o]>d[o]&&h[o]>r&&(r=h[o])}r>-1/0&&(j[e]=Math.max(Math.min(r,d[e]-.6),d[e]-2))}let M=new Uint16Array(a*4);for(let e=0;e<a;e++){M[e*4]=Ai(d[e]-y),M[e*4+1]=Ai(Math.max(j[e],y-6e4)-y);let t=b[e],n=x[e]/255,r=e=>e&128?1:(e&127)==1?.5:0,i=r(t);if(!t&&x[e]&1)i=.5;else if(!t&&n>0){let[t,n]=[e%130,Math.floor(e/130)];for(let e=0;e<8&&i===0;e++){let[a,o]=[t+[1,-1,0,0,1,1,-1,-1][e],n+[0,0,1,-1,1,-1,1,-1][e]];a>=0&&o>=0&&a<130&&o<130&&b[o*130+a]&&(i=r(b[o*130+a]))}}M[e*4+2]=Ai(n),M[e*4+3]=Ai(i*n)}let N=new Uint8Array(i*4),P=Wi(p,E,zi(w)),F=A?Fi(P,A):null,ee=Ui(P,F),te=new Uint8Array(i);if(D)for(let e=0;e<i;e++)te[e]=D[e]===1&&p[e]<=11&&!S[e]?255:0;for(let e=0;e<i;e++)N[e*4]=P[e]|(O&&P[e]===18?O[e]<<5:0),N[e*4+1]=m[e]&51|(m[e]&64?4:0)|(m[e]&128?8:0)|(E&&E[e*2+1]===3?64:0)|ee[e],N[e*4+2]=f[e]&255,N[e*4+3]=S[e]?1+(S[e]-1)%254:D&&p[e]===18?D[e]:te[e];let I=null;if(F){I=new Uint8Array(69696);let e=e=>Math.min(127,Math.max(0,e-2));for(let t=0,n=0;t<132;t++)for(let r=0;r<132;r++,n++){let i=e(t)*128+e(r);for(let e=0;e<4;e++)I[n*4+e]=N[i*4+e];F[n]!==P[i]&&(I[n*4]=F[n])}}let ne=[];for(let e=0;e<s;e++)ne.push(e);let re=new Float32Array(s),L=new Float64Array(s);for(let e=0;e<s;e++)re[e]=o.getFloat32(g+e*20+8,!0),L[e]=Di(o.getUint16(g+e*20,!0),r,T)?.height_ft??0;ne.sort((e,t)=>L[e]-L[t]||re[e]-re[t]);let ie=new Float32Array(s*6);ne.forEach((e,t)=>{let n=g+e*20;ie[t*6]=o.getUint16(n,!0),ie[t*6+1]=o.getUint8(n+2)|o.getUint8(n+3)<<8,ie[t*6+2]=o.getFloat32(n+4,!0),ie[t*6+3]=o.getFloat32(n+8,!0),ie[t*6+4]=o.getFloat32(n+12,!0),ie[t*6+5]=o.getFloat32(n+16,!0)});let R=C.length?pn(C,8192):null;return{flags:qi(Ki(N,p,E,ie,r,T),w),nObj:s,atmosphere:c,sea:l,stone:u,base:y,data:N,rimmed:I,hdata:M,heights:d.slice(),stand:Li(d,E),tier:f.slice(),surface:p.slice(),raised:E,objs:ie,roofMesh:R,groundCut:Gr(C,R,8192),battlements:C.filter(e=>e.battlements),sands:C.flatMap(e=>e.parts.filter(t=>t.kind===12&&!e.battlements).map(e=>e.pts)),shapes:w,sprites:T,lava:k}}var Ni=17;function Pi(e,t,n){return e[n*4+3]!==0&&t[n]!==18&&t[n]>11}function Fi(e,t){let n=new Uint8Array(17424),r=e=>Math.min(127,Math.max(0,e-2)),i=0;for(let a=0,o=0;a<132;a++)for(let s=0;s<132;s++,o++){let c=s>=2&&a>=2&&s<130&&a<130?255:t[i++];n[o]=c===255?e[r(a)*128+r(s)]:c}return n}var Ii=1;function Li(e,t){let n=null;for(let r=0;t&&r<16384;r++)t[r*2+1]===Ii&&t[r*2]&&(n??=e.slice(),n[(Math.floor(r/128)+1)*130+r%128+1]+=(t[r*2]-80)/4);return n}function Ri(e){let t=e.pts,n=Math.round(t[1]/64),r=[];for(let e=8;e+1<t.length;e+=2)r.push([t[e],t[e+1]]);return{treads:Math.round(t[0]/64),first:!!(n&1),last:!!(n&2),worn:!!(n&4),half:e.size/2,wall:t[2],drawn:t[3]>0,drop:[[t[4]/64,t[5]/64],[t[6]/64,t[7]/64]],line:r}}function zi(e){let t=null;for(let n of e){if(n.kind!==38)continue;t??=new Uint8Array(16384);let{line:e,half:r,wall:i}=Ri(n),a=(r+i)/64;for(let n=0;n+1<e.length;n++){let[r,i,o,s]=[...e[n],...e[n+1]].map(e=>e/64),c=Math.hypot(o-r,s-i)||1,[l,u]=[(o-r)/c,(s-i)/c];for(let e=Math.max(0,Math.floor(Math.min(i,s)-a));e<=Math.min(127,Math.max(i,s)+a);e++)for(let n=Math.max(0,Math.floor(Math.min(r,o)-a));n<=Math.min(127,Math.max(r,o)+a);n++){let[o,s]=[n+.5-r,e+.5-i],d=o*l+s*u;d>=0&&d<=c&&Math.abs(s*l-o*u)<=a&&(t[e*128+n]=1)}}}return t}var Bi=540672,Vi=9215,Hi=1<<18;function Ui(e,t){let n=new Uint8Array(16384),[r,i,a]=t?[t,132,2]:[e,128,0],o=new Int32Array(r.length);for(let e=0;e<r.length;e++){let t=e%i;o[e]=1<<r[e]|(t>0?1<<r[e-1]:0)|(t<i-1?1<<r[e+1]:0)}for(let e=0;e<128;e++)for(let t=0;t<128;t++){let r=(e+a)*i+t+a,s=o[r]|(r>=i?o[r-i]:0)|(r+i<o.length?o[r+i]:0),c=s&2106367;(s&Bi&&s&271359||s&Hi&&s&Vi||c&c-1)&&(n[e*128+t]=128)}return n}function Wi(e,t,n){let r=e.slice(),i=r=>!!n?.[r]||e[r]===Ni||!!t&&t[r*2]>0&&(t[r*2+1]===7||t[r*2+1]===8),a=new Uint8Array(16384),o=0;for(let e=0;e<16384;e++)i(e)||(a[e]=1,o++);if(o===16384)return r;let s=[];for(let e=0;e<16384;e++){let t=e%128;a[e]&&(t>0&&!a[e-1]||t<127&&!a[e+1]||e>=128&&!a[e-128]||e<16256&&!a[e+128])&&s.push(e)}for(;s.length;){let e=[],t=(t,n)=>{a[t]||(a[t]=1,r[t]=r[n],e.push(t))};for(let e of s){let n=e%128;n>0&&t(e-1,e),n<127&&t(e+1,e),e>=128&&t(e-128,e),e<16256&&t(e+128,e)}s=e}return r}var Gi=new Map([[`hedge`,[.49,.29]],[`vegetable row`,[.98,.3]],[`wattle fence`,[.49,.12]],[`picket fence`,[.49,.1]],[`iron railing`,[.49,.1]],[`stockade`,[.49,.22]],[`gate`,[.49,.1]]]);function Ki(e,t,n,r,i,a){let o=new Uint8Array(16384);for(let r=0;r<16384;r++){let i=0;(e[r*4+1]&16||t[r]>=10&&t[r]<=12)&&(i|=4),(Pi(e,t,r)||n&&n[r*2]>0&&(n[r*2+1]===7||n[r*2+1]===8))&&(i|=3),o[r]=i}for(let e=0;e<r.length;e+=6){let t=Di(r[e],i,a);if(!t)continue;let n=+!!t.blocks_sight|(t.blocks_move?2:0)|(t.difficult?4:0);if(!n)continue;let[s,c,l]=[r[e+2],r[e+3],r[e+5]],u=r[e]<1e3&&t.name!==void 0?Gi.get(t.name):void 0;if(u){let[t,i]=[Math.cos(r[e+4]),Math.sin(r[e+4])],[a,d]=[u[0]*l,u[1]*l];for(let e=-a;e<=a+1e-6;e+=Math.min(.1,a))for(let r=-d;r<=d+1e-6;r+=Math.min(.1,d)){let[a,l]=[Math.floor(s+t*e-i*r),Math.floor(c+i*e+t*r)];a>=0&&l>=0&&a<128&&l<128&&(o[l*128+a]|=n)}continue}let d=Math.max(.5,t.radius*l*(n&3?.5:.8));for(let e=Math.max(0,Math.floor(c-d));e<=Math.min(127,Math.floor(c+d));e++)for(let t=Math.max(0,Math.floor(s-d));t<=Math.min(127,Math.floor(s+d));t++)(t+.5-s)**2+(e+.5-c)**2<=d*d&&(o[e*128+t]|=n)}return o}function qi(e,t){for(let n of t){if(n.kind!==37)continue;let t=Le(n.pts,64),r=(t.rules&2?1:0)|(t.rules&1?2:0)|(t.rules&4?4:0);if(!(t.rules&8)||!r)continue;let[i,a,o,s]=[t.at[0]/64,t.at[1]/64,t.axis[0],t.axis[1]],c=(t,n)=>{t>=0&&n>=0&&t<128&&n<128&&(e[n*128+t]|=r)};for(let e=t.y;e<t.y+t.h;e++)for(let n=t.x;n<t.x+t.w;n++){let[t,r]=[Math.floor(i+o*(n+.5)-s*(e+.5)),Math.floor(a+s*(n+.5)+o*(e+.5))];c(t,r);for(let l=r-1;l<=r+1;l++)for(let r=t-1;r<=t+1;r++){let[t,u]=[r+.5-i,l+.5-a],[d,f]=[t*o+u*s-n,u*o-t*s-e];d>=0&&f>=0&&d<1&&f<1&&c(r,l)}}}return e}var Ji=`#version 300 es
in vec2 aPosition;
in vec2 aUV;

out vec2 vUV;
out vec2 vLocal;

uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;

void main() {
    mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
    gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
    vUV = aUV;
    vLocal = aPosition;
}
`,Yi=2048,Xi=new WeakMap,Zi={moveTo:2,lineTo:2,quadraticCurveTo:4,bezierCurveTo:6,arc:3,arcTo:5,circle:3,ellipse:4,rect:4,roundRect:5};function Qi(e,t){let n=new Proxy(e,{get(e,r,i){let a=Reflect.get(e,r,i);if(typeof a!=`function`)return a;let o=String(r);return(...r)=>{let i=r;if(o in Zi)i=r.map((e,n)=>n<Zi[o]&&typeof e==`number`?e*t:e);else if(o===`poly`)i=[r[0].map(e=>e*t),...r.slice(1)];else if(o===`setTransform`&&typeof r[0]==`number`)i=r.map((e,n)=>n>=4&&typeof e==`number`?e*t:e);else if(o===`stroke`&&r[0]&&typeof r[0]==`object`){let e=r[0];i=[{...e,width:(e.width??1)*t},...r.slice(1)]}let s=a.apply(e,i);return s===e?n:s}}});return n}var $i=class e{renderer;pages=[];frames=new Map;pending=[];constructor(e){this.renderer=e}static for(t){let n=Xi.get(t);return n||Xi.set(t,n=new e(t)),n}static drop(e){Xi.delete(e)}get(e,t,n=[0,0]){let r=this.frames.get(e);if(r)return r;let i=new V;t(Qi(i,64));let a=i.getLocalBounds();if(a.width<=0||a.height<=0)return i.destroy(),null;let[o,s]=[Math.floor(a.x)-2,Math.floor(a.y)-2],[c,u]=[Math.ceil(a.width)+4,Math.ceil(a.height)+4];if(c>Yi-8||u>Yi-8)return i.destroy(),null;let[d,f,p]=this.place(c,u);i.position.set(f-o,p-s),this.pending.push({page:d,g:i});let m={texture:new l({source:d.rt.source,frame:new x(f,p,c,u)}),x:o/64-n[0],y:s/64-n[1]};return this.frames.set(e,m),m}flush(){if(!this.pending.length)return;let e=new Map;for(let{page:t,g:n}of this.pending){let r=e.get(t);r?r.push(n):e.set(t,[n])}this.pending=[];for(let[t,n]of e){let e=new k;e.addChild(...n),this.renderer.render({container:e,target:t.rt,clear:!1,transform:new v}),t.rt.source.updateMipmaps(),e.destroy({children:!0})}}place(e,t){let n=Math.ceil(e/8)*8+8,r=Math.ceil(t/8)*8+8,i=this.pages[this.pages.length-1];if(i&&i.x+n>Yi&&(i.x=0,i.y+=i.rowH,i.rowH=0),!i||i.y+r>Yi){let e=De.create({width:Yi,height:Yi,resolution:1,autoGenerateMipmaps:!0,mipLevelCount:4});this.renderer.render({container:new k,target:e,clear:!0}),i={rt:e,x:0,y:0,rowH:0},this.pages.push(i)}let a=[i,i.x,i.y];return i.x+=n,i.rowH=Math.max(i.rowH,r),a}};function ea(e){let t=0;for(let n=0;n<e.length;n++){let[r,i]=e[n],[a,o]=e[(n+1)%e.length];t+=r*o-a*i}return t}var ta=e=>ea(e)<0?e.reverse():e;function na(e){let t=[];for(let n of e){let e=t[t.length-1];(!e||Math.abs(e[0]-n[0])+Math.abs(e[1]-n[1])>1e-6)&&t.push(n)}for(;t.length>1&&Math.abs(t[0][0]-t[t.length-1][0])+Math.abs(t[0][1]-t[t.length-1][1])<=1e-6;)t.pop();return t}function ra(e,t){let n=e;for(let e=0;e<t.length&&n.length;e++){let r=t[e],i=t[(e+1)%t.length],a=e=>(i[0]-r[0])*(e[1]-r[1])-(i[1]-r[1])*(e[0]-r[0]),o=n;n=[];for(let e=0;e<o.length;e++){let t=o[e],r=o[(e+1)%o.length],[i,s]=[a(t),a(r)];if(i>=0&&n.push(t),i>=0!=s>=0){let e=i/(i-s);n.push([t[0]+(r[0]-t[0])*e,t[1]+(r[1]-t[1])*e])}}}return n.length>=3?n:[]}function ia(e,t,n){let[r,i]=[0,1],a=[t[0]-e[0],t[1]-e[1]];for(let t=0;t<n.length;t++){let o=n[t],s=n[(t+1)%n.length],c=(s[0]-o[0])*(e[1]-o[1])-(s[1]-o[1])*(e[0]-o[0]),l=(s[0]-o[0])*a[1]-(s[1]-o[1])*a[0];if(Math.abs(l)<1e-12){if(c<0)return null;continue}let u=-c/l;if(l>0?r=Math.max(r,u):i=Math.min(i,u),r>i)return null}return i-r>1e-6?[r,i]:null}function aa(e,t,n){let r=[[0,1]];for(let i of n){let n=ia(e,t,i);n&&(r=r.flatMap(([e,t])=>{if(n[1]<=e||n[0]>=t)return[[e,t]];let r=[];return n[0]>e&&r.push([e,n[0]]),n[1]<t&&r.push([n[1],t]),r}))}let i=n=>[e[0]+(t[0]-e[0])*n,e[1]+(t[1]-e[1])*n];return r.filter(([e,t])=>t-e>1e-4).map(([e,t])=>[i(e),i(t)])}function oa(e,t,n){let r=[e[0]-t[0]*4,e[1]-t[1]*4],i=[e[0]+t[0]*4,e[1]+t[1]*4],a=ia(r,i,n);if(!a)return null;let o=[r[0]+(i[0]-r[0])*a[1],r[1]+(i[1]-r[1])*a[1]];return{at:o,tangent:ca(o,n)}}function sa(e,t,n){return oa(e,[-t[0],-t[1]],n)}function ca(e,t,n=.35){let r=1/0,i=0,a=0,o=!1,s=t.length,c=e=>{let n=t[(e%s+s)%s],r=t[((e+1)%s+s)%s],i=Math.hypot(r[0]-n[0],r[1]-n[1])||1;return[(r[0]-n[0])/i,(r[1]-n[1])/i]};for(let n=0;n<s;n++){let c=t[n],l=t[(n+1)%s],[u,d]=[l[0]-c[0],l[1]-c[1]],f=u*u+d*d;if(f<1e-12)continue;let p=Math.max(0,Math.min(1,((e[0]-c[0])*u+(e[1]-c[1])*d)/f)),m=Math.hypot(c[0]+u*p-e[0],c[1]+d*p-e[1]);m<r&&([r,i,a,o]=[m,n,(p>.5?1-p:p)*Math.sqrt(f),p>.5])}let l=c(i),u=a>=n?null:c(o?i+1:i-1);if(!u)return l;let[d,f]=[l[0]+u[0],l[1]+u[1]],p=Math.hypot(d,f)||1;return[d/p,f/p]}function la(e,t){return ca(e,t.reduce((t,n)=>Math.abs(q(e,n))<Math.abs(q(e,t))?n:t,t[0]))}function ua(e,t=.12){let n=[];for(let r=0;r<e.length;r++){let i=e[r],a=e[(r+1)%e.length],o=Math.hypot(a[0]-i[0],a[1]-i[1]);if(o<1e-9)continue;let s=Math.max(1,Math.ceil(o/t)),c=[(a[1]-i[1])/o,-(a[0]-i[0])/o];for(let e=0;e<s;e++){let t=[i[0]+(a[0]-i[0])*e/s,i[1]+(a[1]-i[1])*e/s],r=[i[0]+(a[0]-i[0])*(e+1)/s,i[1]+(a[1]-i[1])*(e+1)/s];n.push({a:t,b:r,out:c})}}return n}function da(e,t){let n=[],r=null;for(let i=0;i<e.length;i++){if(!t(i)){r=null;continue}r||(r=[e[i].a],n.push(r)),r.push(e[i].b)}if(n.length>1&&t(0)&&t(e.length-1)){let e=n.shift();n[n.length-1].push(...e.slice(1))}return n}function fa(e){let[t,n,r]=[Math.min(e.a[0],e.b[0]),Math.min(e.a[1],e.b[1]),Math.max(e.a[0],e.b[0])];return t===r?[[t-1,n],[t,n]]:[[t,n-1],[t,n]]}function q(e,t){let n=1/0;for(let r=0;r<t.length;r++){let i=t[r],a=t[(r+1)%t.length],o=Math.hypot(a[0]-i[0],a[1]-i[1]);o<1e-12||(n=Math.min(n,((a[0]-i[0])*(e[1]-i[1])-(a[1]-i[1])*(e[0]-i[0]))/o))}return n}var pa=(e,t)=>t.reduce((t,n)=>Math.max(t,q(e,n)),-1/0),ma=(e,t)=>t.map(t=>ra(e,t)).filter(e=>e.length);function ha(e,t,n){return ga(n.map(n=>ia(e,t,n)).filter(e=>!!e))}function ga(e){e.sort((e,t)=>e[0]-t[0]);let t=[];for(let n of e){let e=t[t.length-1];e&&n[0]<=e[1]+1e-6?e[1]=Math.max(e[1],n[1]):t.push([n[0],n[1]])}return t}function _a(e,t,n){let r=ha([e[0]-t[0]*4,e[1]-t[1]*4],[e[0]+t[0]*4,e[1]+t[1]*4],n).map(([e,t])=>[(e-.5)*2*4,(t-.5)*2*4]);if(!r.length)return null;let i=(r.find(([e,t])=>e<=1e-6&&t>=-1e-6)??r.filter(([,e])=>e<0).pop()??r[0])[1],a=[e[0]+t[0]*i,e[1]+t[1]*i];return{t:i,tangent:ca(a,n.reduce((e,t)=>Math.abs(q(a,t))<Math.abs(q(a,e))?t:e,n[0]))}}function va(e,t,n){let r=_a(e,t,n);if(r&&Math.abs(r.t)<=.75)return{at:[e[0]+t[0]*r.t,e[1]+t[1]*r.t],t:r.t,tangent:r.tangent};let i=null,a=1/0;for(let r of n)for(let o=0;o<r.length;o++){let s=r[o],c=r[(o+1)%r.length],[l,u]=[c[0]-s[0],c[1]-s[1]],d=l*l+u*u;if(d<1e-12)continue;let f=Math.max(0,Math.min(1,((e[0]-s[0])*l+(e[1]-s[1])*u)/d)),p=[s[0]+l*f,s[1]+u*f];if(n.some(e=>e!==r&&q(p,e)>1e-4))continue;let m=Math.hypot(p[0]-e[0],p[1]-e[1]);m<a&&(a=m,i={at:p,t:(p[0]-e[0])*t[0]+(p[1]-e[1])*t[1],tangent:ca(p,r)})}return i}var ya=(e,t)=>t.reduce((t,n)=>Math.abs(q(e,n))<Math.abs(q(e,t))?n:t,t[0]);function ba(e,t){let n=[e[1],-e[0]];return n[0]*t[0]+n[1]*t[1]<0?[-n[0],-n[1]]:n}function xa(e,t,n,r,i){let a=oa(t,n,e)??oa(r,i,e);return a?Math.max(0,(t[0]-a.at[0])*n[0]+(t[1]-a.at[1])*n[1]):null}function Sa(e,t,n){let r=ia(e,t,n);return r&&r[1]<1-1e-9?[e[0]+(t[0]-e[0])*r[1],e[1]+(t[1]-e[1])*r[1]]:t}function Ca(e,t,n,r,i){let a=[-t[1],t[0]],o=e;for(let e=0;e<6;e++){let e=[-1,1].flatMap(e=>[-1,1].map(i=>[o[0]+t[0]*n*e+a[0]*r*i,o[1]+t[1]*n*e+a[1]*r*i])),s=-J-Math.min(...e.map(e=>pa(e,i)));if(s<=1e-4)break;o=[o[0]+a[0]*(s+.001),o[1]+a[1]*(s+.001)]}return o}function wa(e,t){let n=[],r=e;for(let e=0;e<t.length&&r.length;e++){let i=t[e],a=t[(e+1)%t.length],o=Ea(r,a,i);o.length&&n.push(o),r=Ea(r,i,a)}return n}function Ta(e,t){let n=[[t[0],t[1]],[t[2],t[1]],[t[2],t[3]],[t[0],t[3]]];if(Math.abs(ea(ra(e,n)))<1e-4)return null;let r=e.flatMap((t,r)=>aa(t,e[(r+1)%e.length],[n])),i=(e,t)=>Math.hypot(e[0]-t[0],e[1]-t[1])<.001,a=r.flatMap((e,t)=>i(r[(t+r.length-1)%r.length][1],e[0])?[]:[t]);if(a.length!==1)return null;let o=[...r.slice(a[0]),...r.slice(0,a[0])],[s,c]=[t[2]-t[0],t[3]-t[1]],l=e=>{let n=[Math.abs(e[1]-t[1]),Math.abs(e[0]-t[2]),Math.abs(e[1]-t[3]),Math.abs(e[0]-t[0])],r=n.indexOf(Math.min(...n));return[e[0]-t[0],s+e[1]-t[1],s+c+t[2]-e[0],2*s+c+t[3]-e[1]][r]},u=2*(s+c),d=l(o[o.length-1][1]),f=e=>((d-l(e))%u+u)%u,p=f(o[0][0]),m=n.filter(e=>f(e)>.001&&f(e)<p-.001).sort((e,t)=>f(e)-f(t));return na([...o.map(e=>e[0]),o[o.length-1][1],...m])}function Ea(e,t,n){let r=e=>(n[0]-t[0])*(e[1]-t[1])-(n[1]-t[1])*(e[0]-t[0]),i=[];for(let t=0;t<e.length;t++){let n=e[t],a=e[(t+1)%e.length],[o,s]=[r(n),r(a)];if(o>=0&&i.push(n),o>=0!=s>=0){let e=o/(o-s);i.push([n[0]+(a[0]-n[0])*e,n[1]+(a[1]-n[1])*e])}}return i.length>=3&&Math.abs(ea(i))>1e-9?i:[]}function Da(e,t){let n=[];for(let r=0;r<e.length;r++){let i=e[r],a=e[(r+1)%e.length],o=Math.hypot(a[0]-i[0],a[1]-i[1]);if(o<1e-9)continue;let s=[(i[0]+a[0])/2,(i[1]+a[1])/2];t.some(t=>t!==e&&q(s,t)>1e-4)||n.push({a:i,b:a,n:[(a[1]-i[1])/o,-(a[0]-i[0])/o]})}return n}function Oa(e,t,n){let r=e.map(e=>e[0]),i=e.map(e=>e[1]),a=2*Math.abs(n),o=[[Math.min(...r)-a,Math.min(...i)-a],[Math.max(...r)+a,Math.min(...i)-a],[Math.max(...r)+a,Math.max(...i)+a],[Math.min(...r)-a,Math.max(...i)+a]],s=new Set(Da(e,t).map(e=>e.a));for(let t=0;t<e.length&&o.length;t++){let r=e[t],i=e[(t+1)%e.length],a=Math.hypot(i[0]-r[0],i[1]-r[1]);if(a<1e-9)continue;let c=s.has(r)?n:0,l=[(i[1]-r[1])/a,-(i[0]-r[0])/a];o=Ea(o,[r[0]+l[0]*c,r[1]+l[1]*c],[i[0]+l[0]*c,i[1]+l[1]*c])}return o}function ka(e){if(e.length<8)return!1;let t=[e.reduce((e,t)=>e+t[0],0)/e.length,e.reduce((e,t)=>e+t[1],0)/e.length],n=e.map(e=>Math.hypot(e[0]-t[0],e[1]-t[1])),r=Math.max(...n);return r>0&&r-Math.min(...n)<=.15*r}var J=.225,Aa=`#version 300 es
// Underground levels, painterly (the battlemap's style): smooth floor outlines from a blurred
// floor field (rock walls roughened by noise in caves and mines, near-straight dressed stone in
// built sites), a lit inked rim where the wall meets the floor, deep textured rock beyond,
// ambient occlusion and NW-light shadows on the floor, floors by material (cave rock, basalt,
// mine earth, sewer brick, flagstones), animated sewage or lava channels, ledges and steps (an
// inked lip, a hatched cliff face, a shadow below), terrain (water with slow ripples, chasms, rubble slopes), and the
// 5-ft grid.
//
// uField: 4 texels per square, linear: r floor (blurred mask), g liquid (blurred), b raised
//         floor (blurred, raise / 20 ft), a the way sewage runs (\`flowAngle\` in underField.ts). Built sites (uSquare): nearest, the floor unblurred;
//         their walls are measured from the squares instead, keeping square corners.
// uCells: one texel per square, nearest: r material, g shape (0 none, a shaped room's slot + 1
//         in uShapes, 255 a cavern breaking in), b variation (a sewer's brick: foam), a floor.
// uShapes: shaped rooms (round, octagon, apses, chamfered: \`roomShapes.ts\`), one column each:
//         row 0 the box round its squares (x0, y0, x1, y1), row 1 shape, material, variation.
//         Their squares are left out of uField and the squares' walls; the floor is drawn from
//         the shape near them (it may stand up to half a square off the squares).
// uCave: linear, 4 texels per square: r caverns breaking into a built level (their floor, and the
//         squares opening into them, blurred as a cave's, drawn with rough rock walls; where uCaverns),
//         g the mycelium carpet, pooled (blurred wide: one soft patch a grove; where uMat).
// uTerrain: terrain (\`kit::TERRAIN\`), linear, 4 texels per square: r water (shallow, and under
//         deep water), g deep water, b chasm, a rubble slope; each blurred, spread into the rock
//         beside it (so it meets the walls). Read only where uHasTerrain.
// uLift: ledges and steps (\`liftField\` in underField.ts), linear, 8 texels a square in built sites
//         (else 4, blurred as the walls): r the signed distance to the nearest edge between floor
//         heights (squares, + on its high side, 128 + 63.5 d), g its rise (/ 20 ft), b how strongly it
//         is drawn (0 on ramps, tapering up within 0.4 sq of one), a on and by ramps 1 + 254 t (t how
//         far up the ramp, 0 at its low floor; its rise in g there; 0 elsewhere). Read only where uHasLift.
// uDist: squares to the nearest floor (\`rockDistance.ts\`), linear, 4 texels per square, DIST_PAD
//         squares past the grid each way, DIST_MAX at 1: the rock is hatched beside the walls by
//         it and fades out beyond (one fetch; the walls themselves come from the fields above).

in vec2 vUV;
in vec2 vLocal;

out vec4 finalColor;

uniform highp sampler2D uNoise;
uniform highp sampler2D uField;
uniform highp sampler2D uCells;
uniform highp sampler2D uShapes;
uniform highp sampler2D uCave;
uniform highp sampler2D uTerrain;
uniform highp sampler2D uLift;
uniform highp sampler2D uDist;

uniform vec2 uN;
uniform vec2 uLight;
uniform float uTime;
uniform float uRough;
uniform float uSquare;
uniform float uLiquid;
uniform float uGhost;
uniform float uGridAlpha;
uniform float uGrid;
// Where this grid sits among its neighbours (squares; a city's sewer sections, so their
// textures run on across the edges), else 0.
uniform vec2 uOrigin;
// Squares of uField beyond the grid each way (a sewer section's, read past its edge so that its
// walls and channels run on), else 0.
uniform float uPad;
// Shaped rooms on the level (0: none), caverns breaking in (0 or 1).
uniform float uShapeCount;
uniform float uCaverns;
uniform float uMat;
uniform float uHasTerrain;
uniform float uHasLift;
// Squares the quad is drawn past the grid each way (a site's, so its rock fades out round it;
// sewer sections meet edge to edge: 0).
uniform float uGrow;
uniform vec4 uColor;
// The site's stone (\`underTheme.ts\`): its wall style (0 plain, 1 dwarven rune-cut blocks with
// thick walls, 2 rough ashlar, 3 dark basalt, 4 pale dusty stone, 5 wet brick, 6 marble, 7 packed
// earth, 8 natural rock: one branch for the whole site), flagstones, the coping on built walls
// and the hatched rock's tone.
uniform float uTheme;
uniform vec3 uStone;
uniform vec3 uCoping;
uniform vec3 uRock;
// A cave's look (\`underTheme.ts\`): 0 none, 1 green, 2 dry, 3 cold, 4 ice; and its cast on the floors.
uniform float uLook;
uniform vec3 uTint;

const vec3 INK = vec3(0.10, 0.085, 0.07);

// Squares a pixel (set first thing in \`main\`, for the functions below).
float gPx;
// How much of this pixel is a ramp (\`ledges\`): the rubble slope's dust and stones thin out over it.
float gRamp = 0.0;
// A built site's raised floors: the dressed stone their faces are cut from, in one flat tone (the
// floor's own flags would carry their joints and light and dark stones down the face).
vec3 gFace = vec3(0.5);
// How much of this pixel is a built ledge's face or its shadow (\`ledgeEdge\`): there the wall's shade
// is lifted as on the gallery's top (else a gallery by the wall has its face in the wall's cast
// shadow, near black, and the drop reads as a trough).
float gLedge = 0.0;
// How far \`d\` (squares to the wall) is a true distance here, 0-1: the floor field's slope is too flat for it
// out in a wide floor's middle.
float gTrue = 1.0;
// How much of this pixel \`terrain\` covers (water, a chasm, a slope): 0 where it has none.
float gTerr = 0.0;

float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
}

float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return texture(uNoise, (i + f + 0.5) / 512.0).r;
}

float fbm(vec2 p) {
    return 0.55 * vnoise(p) + 0.3 * vnoise(p * 2.13 + 7.1) + 0.15 * vnoise(p * 4.37 + 3.3);
}

vec4 field(vec2 q) {
    vec2 u = (q + uPad) / (uN + 2.0 * uPad);
    // (Past the texture, round a site's grid: rock.)
    if (any(lessThan(u, vec2(0.0))) || any(greaterThan(u, vec2(1.0)))) return vec4(0.0, 0.0, 0.0, 0.5);
    return texture(uField, u);
}

// Thin dark seams where noise crosses a level (cracks in rock and stone): about \`w\` of the
// noise's range wide, never wider than ~1.5 px (so close up they stay ink lines, not bands).
float seam(float v, float w) {
    float px = fwidth(v) * 1.5;
    return 1.0 - smoothstep(0.0, max(min(w, px), 1e-4), abs(v - 0.5));
}

// (\`p\`: position for noise, continuous from one section of sewers to the next.)
vec3 rockMass(vec2 p, float depth) {
    vec3 c = vec3(0.25, 0.23, 0.21);
    c *= 0.72 + 0.5 * vnoise(p * 0.55) + 0.12 * (vnoise(p * 2.4 + 5.0) - 0.5);
    // Fractures.
    c = mix(c, c * 0.6, seam(vnoise(p * 1.1 + 3.0), 0.03));
    // Deeper into the rock is darker.
    return c * mix(1.0, 0.5, smoothstep(0.0, 2.5, depth));
}

const float DIST_PAD = 4.0;
const float DIST_MAX = 8.0;

// The rock beside the walls, inked as on a hand-drawn dungeon map: short parallel strokes in
// small clusters, each cluster at its own angle, densest at the wall and thinning out, on a
// stone tone. \`depth\`: squares into the rock; \`px\`: squares a pixel. Strokes under ~2 px apart
// give way to their average tone (no shimmer). Clusters are the cells of a jittered grid
// (nearest centre), from hashes alone: one noise lookup, for the tone.
vec3 hatchedRock(vec2 p, float depth, float px, out float cut, out float ra) {
    cut = 0.0;
    // (Ice rock flat: one pale tone, no mottling.)
    vec3 c = uLook > 3.5 ? uRock : uRock * (0.92 + 0.16 * vnoise(p * 0.55));
    // (Ice rock is inked in a deep blue-grey, not black.)
    vec3 inkc = uLook > 3.5 ? vec3(0.36, 0.48, 0.6) : mix(INK, uRock, 0.18);
    // (The flat tone only close to the wall, ragged per cluster, so the rock is never paler than the ground.)
    float toneA = 0.55;
    float inkA = 0.0;
    float out1 = smoothstep(0.3, 2.0, depth);
    // Strokes this far apart (squares), half this thick (squares: about a pixel, bolder close up).
    const float GAP = 0.20;
    float hw = min(max(mix(0.03, 0.022, out1), 0.55 * px), 0.3 * GAP);
    float sharp = smoothstep(1.8, 3.0, GAP / max(px, 1e-5));
    float dens = mix(0.95, 0.15, out1);
    if (sharp > 0.0) {
        vec2 hc = p * 1.1;
        vec2 base = floor(hc);
        float best = 9.0;
        float second = 9.0;
        vec2 id = base;
        vec2 rel = vec2(0.0);
        for (int j = -1; j <= 1; j++) {
            for (int i = -1; i <= 1; i++) {
                vec2 cc = base + vec2(float(i), float(j));
                vec2 dv = hc - cc - 0.15 - 0.7 * vec2(hash21(cc), hash21(cc + 17.3));
                float dd = dot(dv, dv);
                if (dd < best) {
                    second = best;
                    best = dd;
                    id = cc;
                    rel = dv;
                } else if (dd < second) {
                    second = dd;
                }
            }
        }
        // (A thin gap between clusters; whole clusters drop out farther from the wall.)
        float edge = (sqrt(second) - sqrt(best)) / 1.1;
        // (Each cluster in or out as a whole; the band ends in ink, not in a haze.)
        float keep = step(hash21(id + 9.1), dens) * step(hash21(id + 11.9), 1.0 - smoothstep(1.2, 3.0, depth));
        // (Straight, parallel strokes: one angle for the whole cluster. The cluster's own
        // shift of where the tone fades out breaks up the outer edge.)
        float a = 3.14159265 * hash21(id + 3.7);
        cut = (hash21(id + 4.9) - 0.5) * 0.8;
        toneA = 0.55 * (1.0 - smoothstep(0.8, 1.6, depth + cut));
        vec2 dir = vec2(cos(a), sin(a));
        vec2 r = rel / 1.1;
        float t = dot(r, vec2(-dir.y, dir.x)) / GAP + hash21(id + 5.3);
        float row = floor(t);
        float h = hash21(vec2(row, 1.3) + id * 7.1);
        // Each stroke a little shorter or longer, a little off the cluster's middle.
        float u = dot(r, dir) - (h - 0.5) * 0.16;
        float half1 = (0.30 + 0.12 * fract(h * 13.7)) * mix(1.0, 0.6, out1);
        float aa = 0.8 * px;
        // (Width varies a quarter either way per stroke; ends round off.)
        float hws = hw * (0.75 + 0.5 * fract(h * 7.3));
        float dy = abs(fract(t) - 0.5) * GAP;
        float end = abs(u) - (half1 - hws);
        float shape = length(vec2(dy, max(end, 0.0)));
        float ink = 1.0 - smoothstep(hws - aa, hws + aa, shape);
        // (Clear of ink just by the wall's lip.)
        ink *= smoothstep(0.1, 0.15 + aa, depth);
        ink *= smoothstep(0.09, 0.12 + aa, edge) * keep;
        inkA = ink * 0.88 * sharp;
    } else {
        toneA = 0.55 * (1.0 - smoothstep(0.8, 1.6, depth));
    }
    // (Too fine to draw: their tone.)
    inkA = max(inkA, (1.0 - sharp) * 2.0 * hw / GAP * dens * 0.45);
    // (Ice: the pale tone solid over the whole rock, so the dark ground dimmed below never shows through
    // between the rooms as smoky dark stone.)
    if (uLook > 3.5) toneA = 0.88;
    ra = mix(toneA, max(toneA, 0.7), inkA);
    return mix(c, inkc, inkA);
}

// A square drawn from the squares: no shape on it (0, or 254: one next to it).
bool fromSquares(float g) {
    float c = g * 255.0;
    return c < 0.5 || abs(c - 254.0) < 0.5;
}

// Built sites: signed distance (squares, + on the floor) to the nearest square of the other
// kind (rock or floor; off the grid is rock), measured square-wise (the larger of the x and
// y gaps), so the wall, its coping and its shadow all keep square corners; and the way from
// the rock toward the floor. Exact within two squares (deeper rock reads as two).
void boxField(vec2 q, out float d, out vec2 n) {
    ivec2 s = clamp(ivec2(floor(q)), ivec2(0), ivec2(uN) - 1);
    vec4 own = texelFetch(uCells, s, 0);
    // (Off the grid, round a site: rock.)
    bool on = all(greaterThanEqual(q, vec2(0.0))) && all(lessThan(q, uN));
    bool fl = on && own.a > 0.5 && fromSquares(own.g);
    float best = 2.0;
    vec2 way = vec2(0.0);
    for (int j = -2; j <= 2; j++) {
        for (int i = -2; i <= 2; i++) {
            // (The outer ring is no nearer than one square: only needed when nothing is.)
            if (max(abs(i), abs(j)) == 2 && best < 1.0) continue;
            ivec2 c = s + ivec2(i, j);
            bool inside = all(greaterThanEqual(c, ivec2(0))) && all(lessThan(c, ivec2(uN)));
            // (A shaped room's squares are drawn from its shape.)
            vec4 t = inside ? texelFetch(uCells, c, 0) : vec4(0.0);
            bool f = t.a > 0.5 && fromSquares(t.g);
            if (f == fl) continue;
            vec2 lo = vec2(c);
            vec2 gap = max(max(lo - q, q - lo - 1.0), 0.0);
            float m = max(gap.x, gap.y);
            if (m < best) {
                best = m;
                way = q - clamp(q, lo, lo + 1.0);
            }
        }
    }
    d = fl ? best : -best;
    n = length(way) > 1e-5 ? normalize(fl ? way : -way) : vec2(0.0);
}

// Shapes: signed distance (squares, + inside) to a box, an ellipse (about its middle; close to
// the edge, as the walls need), an apse (its round end at low y), and to each shape in its box.
float boxIn(vec2 p, vec2 lo, vec2 hi) {
    vec2 d = min(p - lo, hi - p);
    if (d.x >= 0.0 && d.y >= 0.0) return min(d.x, d.y);
    return -length(max(-d, 0.0));
}

float ellipseIn(vec2 p, vec2 r) {
    float k0 = length(p / r);
    float k1 = length(p / (r * r));
    return k0 < 1e-4 ? min(r.x, r.y) : (1.0 - k0) * k0 / k1;
}

float apseIn(vec2 p, vec2 lo, vec2 hi) {
    vec2 sz = hi - lo;
    float r = min(sz.x * 0.5, sz.y - 1.0);
    if (r < 1.0) return boxIn(p, lo, hi);
    float rect = boxIn(p, vec2(lo.x, lo.y + r), hi);
    // (The whole ellipse, cut only by the box's far side: cut along its middle as well, the seam
    // where it meets the rectangle read as a wall, and drew a band of wall shade across the room.)
    float end = min(ellipseIn(p - vec2(lo.x + sz.x * 0.5, lo.y + r), vec2(sz.x * 0.5, r)), hi.y - p.y);
    return max(rect, end);
}

// 1 round, 2 octagon, 3-6 apse north, east, south, west, 7 chamfered (\`interior/shape.rs\`).
float shapeIn(int code, vec2 p, vec2 lo, vec2 hi) {
    vec2 c = 0.5 * (lo + hi);
    vec2 hs = 0.5 * (hi - lo);
    if (code == 1) {
        float r = min(hs.x, hs.y);
        vec2 e = abs(p - c) - (hs - r);
        return -(length(max(e, 0.0)) + min(max(e.x, e.y), 0.0) - r);
    }
    if (code == 2 || code == 7) {
        float side = 2.0 * min(hs.x, hs.y);
        float cut = code == 2 ? 0.29289322 * side : (side >= 3.0 ? 0.75 : 0.5);
        vec2 d = abs(p - c);
        return min(boxIn(p, lo, hi), (hs.x + hs.y - cut - d.x - d.y) * 0.70710678);
    }
    if (code == 3) return apseIn(p, lo, hi);
    if (code == 5) return apseIn(vec2(p.x, -p.y), vec2(lo.x, -hi.y), vec2(hi.x, -lo.y));
    if (code == 6) return apseIn(p.yx, lo.yx, hi.yx);
    if (code == 4) return apseIn(vec2(p.y, -p.x), vec2(lo.y, -hi.x), vec2(hi.y, -lo.x));
    return boxIn(p, lo, hi);
}

// Shaped room \`slot\` (1-based): its box and look (shape, material, variation).
void shapeSlot(int slot, out vec2 lo, out vec2 hi, out vec3 look) {
    vec4 b = floor(texelFetch(uShapes, ivec2(slot - 1, 0), 0) * 255.0 + 0.5);
    lo = b.xy;
    hi = b.zw;
    look = floor(texelFetch(uShapes, ivec2(slot - 1, 1), 0).rgb * 255.0 + 0.5);
}

float segment(vec2 p, vec2 a, vec2 b) {
    vec2 pa = p - a;
    vec2 ba = b - a;
    return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
}

// A rune cut into a dwarven block (0-1: how much groove): a stave and one or two twigs off it,
// which and where by \`h\`. \`g\`: from the block's middle (squares). Gone below ~2 px a stroke.
float rune(vec2 g, float h) {
    float sx = sign(fract(h * 5.3) - 0.5);
    float y1 = 0.25 - 0.3 * fract(h * 3.1);
    float y2 = -0.05 - 0.2 * fract(h * 9.7);
    float r = segment(g, vec2(0.0, -0.3), vec2(0.0, 0.3));
    r = min(r, segment(g, vec2(0.0, y1), vec2(0.2 * sx, y1 + (fract(h * 2.3) > 0.5 ? 0.2 : -0.2))));
    if (fract(h * 7.7) > 0.45) r = min(r, segment(g, vec2(0.0, y2), vec2(-0.2 * sx, y2 - 0.18)));
    float w = 0.03;
    float aa = max(gPx * 0.8, 0.004);
    return (1.0 - smoothstep(w - aa, w + aa, r)) * (1.0 - smoothstep(0.02, 0.035, gPx));
}

vec3 floorColor(int mat, vec2 q, vec2 p, float var) {
    vec3 c;
    if (mat == 0) {
        // Cave floor: mottled rock in broad patches, fine cracks, grit (relief and pebbles
        // are added for every natural floor).
        c = vec3(0.49, 0.45, 0.40) * (0.84 + 0.24 * vnoise(p * 0.35));
        c = mix(c, c * vec3(0.94, 0.96, 1.0), smoothstep(0.4, 0.7, vnoise(p * 0.25 + 20.0)) * 0.4);
        c = mix(c, c * 0.68, seam(vnoise(p * 0.9 + 4.0), 0.02));
        c = mix(c, c * 0.82, smoothstep(0.8, 0.92, vnoise(p * 6.3 + 9.0)) * 0.5);
    } else if (mat == 1) {
        // Basalt: dark, columnar cracks, glints.
        c = vec3(0.30, 0.28, 0.27) * (0.85 + 0.25 * fbm(p * 0.8));
        c = mix(c, c * 0.45, seam(vnoise(p * 1.9 + 2.0), 0.04));
        c += vec3(0.12) * smoothstep(0.93, 0.98, vnoise(p * 9.0));
    } else if (mat == 2) {
        // Mine floor: packed earth and gravel.
        c = vec3(0.47, 0.39, 0.30) * (0.82 + 0.3 * fbm(p * 0.6));
        c = mix(c, vec3(0.40, 0.38, 0.36), smoothstep(0.75, 0.88, vnoise(p * 6.0)) * 0.6);
        c = mix(c, c * 0.75, smoothstep(0.4, 0.6, vnoise(p * vec2(0.6, 3.0))) * 0.3);
    } else if (mat == 3) {
        // Sewer walkway by the city (\`under::sewer_stone\`, in a section's low bits of \`var\`):
        // running-bond brick, dressed flags or rough rubble, warm (buff, sandstone) or cool;
        // each piece one of three flat tones, mid-tone joints, the NW edge of flags and rubble
        // lit. Pieces are numbered from the world (one across a section's edge is one piece).
        float st = uPad > 0.5 ? mod(var + 0.5, 8.0) - 0.5 : 0.0;
        float warm = step(3.5, st);
        float kind = st - 4.0 * warm;
        vec2 sc = kind < 0.5 ? vec2(2.0, 4.0) : kind < 1.5 ? vec2(1.0, 1.5) : vec2(2.4, 2.8);
        vec2 b = q * sc;
        float row = floor(b.y);
        float shift = kind < 1.5 ? 0.5 * mod(row, 2.0) : hash21(vec2(row + mod(uOrigin.y * sc.y, 1024.0), 4.1));
        b.x += shift;
        vec2 id = mod(floor(b) + mod(uOrigin * sc, 1024.0), 1024.0);
        vec2 g = fract(b);
        float tone = floor(hash21(id) * 2.999) * 0.5;
        // (Square units from the piece's edge, and the way out to it.)
        vec2 eg = min(g, 1.0 - g) / sc;
        vec2 out2 = eg.x < eg.y ? vec2(sign(g.x - 0.5), 0.0) : vec2(0.0, sign(g.y - 0.5));
        float edge = min(eg.x, eg.y);
        float jw = 0.035;
        if (kind > 1.5) {
            // Rubble: rounded stones of a few sizes, jittered in their cells.
            vec2 v = (g - 0.5 - 0.12 * (vec2(hash21(id + 2.2), hash21(id + 5.9)) - 0.5)) / sc;
            vec2 hs = (0.5 - 0.06 - 0.05 * hash21(id + 8.1)) / sc;
            float rr = 0.12;
            vec2 a = abs(v) - hs + rr;
            edge = rr - length(max(a, 0.0)) - min(max(a.x, a.y), 0.0);
            out2 = normalize(v + 1e-4);
            jw = 0.03;
        }
        vec3 base = kind < 0.5 ? mix(vec3(0.52, 0.41, 0.34), vec3(0.62, 0.52, 0.38), warm)
                  : kind < 1.5 ? mix(vec3(0.56, 0.55, 0.52), vec3(0.63, 0.56, 0.44), warm)
                  : mix(vec3(0.54, 0.52, 0.48), vec3(0.62, 0.55, 0.44), warm);
        c = base * (kind < 0.5 ? 0.9 + 0.14 * tone : 0.87 + 0.2 * tone);
        // Patches (one block of 3 x 3 squares in a few): repaired in another tone, following the
        // pieces; cracks across others.
        vec2 pc = (floor(b) + 0.5 - vec2(shift, 0.0)) / sc;
        vec2 pw = floor((q + uOrigin) / 3.0);
        float ph = hash21(mod(pw, 1024.0) + 11.3);
        vec2 pm = pw * 3.0 - uOrigin + 1.5 + (vec2(hash21(pw + 3.3), hash21(pw + 6.1)) - 0.5) * 0.8;
        vec2 pd = abs(pc - pm) - vec2(0.5, 0.45) - 0.5 * vec2(hash21(pw + 9.4), hash21(pw + 1.8));
        if (ph > 0.78 && max(pd.x, pd.y) < 0.0) {
            c = mix(c, (kind < 0.5 ? vec3(0.63, 0.56, 0.47) : vec3(0.49, 0.46, 0.42)) * (0.92 + 0.12 * tone), 0.85);
        }
        if (edge > 0.0) {
            // The edge toward the light lit, the far edge shaded (flags and rubble).
            float bev = (1.0 - smoothstep(0.02, 0.08, edge)) * step(0.5, kind);
            c *= 1.0 - 0.1 * bev * dot(out2, uLight) / max(length(uLight), 1e-4);
        }
        if (ph > 0.62 && ph <= 0.78) {
            float ca = 6.2832 * hash21(pw + 4.7);
            vec2 ct = vec2(cos(ca), sin(ca));
            vec2 cv = q - pm;
            float along = dot(cv, ct);
            float cd = dot(cv, vec2(-ct.y, ct.x)) + 0.12 * sin(along * 4.0 + ca) + 0.06 * sin(along * 9.0);
            float cw = 0.018 + fwidth(cd);
            c = mix(c, c * 0.68, (1.0 - smoothstep(cw * 0.5, cw, abs(cd))) * (1.0 - smoothstep(0.8, 1.3, abs(along))));
        }
        float joint = 1.0 - smoothstep(jw * 0.5, jw, edge);
        c = mix(c, mix(base * 0.6, vec3(0.34, 0.32, 0.28), 0.5), joint * (kind < 0.5 ? 0.85 : 0.6));
        c = mix(c, c * vec3(0.72, 0.77, 0.62), smoothstep(0.5, 0.8, fbm(p * 0.5 + 2.0)) * 0.4);
    } else if (mat == 7) {
        // Marble: a square slab per square, light and dark in turn, veined.
        vec2 cell = floor(q);
        vec2 g = fract(q);
        c = mix(vec3(0.80, 0.78, 0.74), vec3(0.60, 0.58, 0.56), mod(cell.x + cell.y, 2.0)) * (0.94 + 0.08 * hash21(cell));
        c = mix(c, c * 0.72, seam(fbm(p * 0.9 + cell * 0.37), 0.015));
        float joint = 1.0 - smoothstep(0.0, 0.02, min(min(g.x, 1.0 - g.x), min(g.y, 1.0 - g.y)));
        c = mix(c, INK * 1.8, joint * 0.3);
    } else if (mat == 8) {
        // Hewn rock: big blocks two squares long in running bond, tight joints. A dwarven hall's
        // two squares each way, a rune cut in some.
        bool dw = uTheme > 0.5 && uTheme < 1.5;
        vec2 b = q * (dw ? vec2(0.5) : vec2(0.5, 1.0));
        b.x += 0.5 * mod(floor(b.y), 2.0);
        vec2 g = fract(b);
        c = uStone * 0.9 * (0.85 + 0.2 * hash21(floor(b))) * (0.92 + 0.12 * vnoise(p * 2.0));
        float joint = 1.0 - smoothstep(0.0, dw ? 0.06 : 0.025, min(min(g.x, 1.0 - g.x) * 2.0, min(g.y, 1.0 - g.y) * (dw ? 2.0 : 1.0)));
        c = mix(c, INK * 1.5, joint * (dw ? 0.75 : 0.4));
        if (dw && hash21(floor(b) + 2.1) > 0.6) c = mix(c, c * 0.6, rune((g - 0.5) * 2.0 * vec2(1.0, 0.8), hash21(floor(b) + 6.3)));
    } else if (mat == 9) {
        // Ice: pale blue, cracked, glinting.
        c = vec3(0.74, 0.84, 0.90) * (0.88 + 0.16 * fbm(p * 0.5));
        c = mix(c, vec3(0.50, 0.64, 0.78), seam(vnoise(p * 1.3 + 2.0), 0.02));
        c += vec3(0.15) * smoothstep(0.94, 0.99, vnoise(p * 8.0));
    } else if (mat == 12) {
        // A fighting pit's packed sand (a boss chamber's sunken arena): pale earthy tan, paler and
        // yellower than the stone round it, in a few big soft shapes: raked paler here, trodden a
        // little darker and browner there (three close flat tones, no grain).
        c = vec3(0.63, 0.57, 0.46);
        c = mix(c, vec3(0.56, 0.49, 0.39), smoothstep(0.5, 0.66, vnoise(p * 0.32 + 5.0)) * 0.9);
        c = mix(c, vec3(0.69, 0.63, 0.52), smoothstep(0.6, 0.72, vnoise(p * 0.45 + 17.0)) * 0.7);
    } else {
        // Flagstones laid to the squares: one stone a square, or a square split in two along its
        // half line (which way and whether, by square). Boss chambers darker, crypts dusty.
        // (\`scale\` cancels out, but keep it: without it Adreno's compiler segfaults on this shader,
        // which kills every WebGL context on the page. Simpler ways of tying this to \`mat\` don't help.)
        float scale = mat == 5 ? 0.7 : mat == 10 ? 0.85 : 1.0;
        vec2 fq = q * scale / scale;
        vec2 sq = floor(fq);
        vec2 g = fract(fq);
        float h = hash21(sq + 3.7);
        vec2 stoneId = sq;
        vec2 e = vec2(0.5);
        if (h > 0.4) {
            // Split across x (two stones side by side) or across y (one above the other).
            bool alongX = h < 0.7;
            float side = step(0.5, alongX ? g.x : g.y);
            stoneId = sq + (alongX ? vec2(side * 0.5 + 0.25, 0.0) : vec2(0.0, side * 0.5 + 0.25));
            e = alongX ? vec2(abs(g.x - 0.5), 1.0) : vec2(1.0, abs(g.y - 0.5));
        }
        float edge = min(min(g.x, 1.0 - g.x), min(g.y, 1.0 - g.y));
        if (h > 0.4) edge = min(edge, min(e.x, e.y));
        edge += 0.025 * (vnoise(p * 6.0) - 0.5);
        float mortar = 1.0 - smoothstep(0.012, 0.04, edge);
        vec3 stone = mat == 5 ? uStone * vec3(0.76, 0.71, 0.74) : mat == 10 ? vec3(0.30, 0.28, 0.30) : uStone;
        c = stone * (0.8 + 0.32 * hash21(stoneId * 1.7 + var)) * (0.9 + 0.15 * vnoise(p * 3.0));
        c = mix(c, INK * 1.6, mortar * 0.35);
    }
    return c;
}

// A cave's biome on its floor: a few big flat patches (moss, drifted sand, frost); the green look's roots
// are \`caveRoots\`. \`d\`: squares from the wall, \`n\`: the wall's normal.
vec3 cave_look(vec3 col, vec2 p, float d, vec2 n) {
    if (uLook < 1.5) {
        col = mix(col, vec3(0.40, 0.50, 0.30), smoothstep(0.58, 0.62, vnoise(p * 0.2 + 31.0)) * 0.7);
    } else if (uLook < 2.5) {
        // (The noise turned off the squares and its lattice bent, so a drift's edge never runs straight.)
        vec2 dq = mat2(0.8, 0.6, -0.6, 0.8) * p * 0.17 + 0.32 * vec2(sin(p.y * 0.61 + 1.3), sin(p.x * 0.53 + 4.1));
        float drift = vnoise(dq + 7.0) + 0.3 * (1.0 - smoothstep(0.0, 1.6, d));
        col = mix(col, vec3(0.82, 0.72, 0.52), smoothstep(0.655, 0.705, drift) * 0.72);
    } else {
        float frost = vnoise(p * 0.19 + 13.0) + 0.3 * (1.0 - smoothstep(0.0, 1.4, d));
        col = mix(col, vec3(0.8, 0.87, 0.92), smoothstep(0.64, 0.68, frost) * 0.7);
    }
    return col;
}

// A tapered stroke from \`a\` (half width \`ra\`) to \`b\` (\`rb\`): signed distance, squares.
float taperSeg(vec2 p, vec2 a, vec2 b, float ra, float rb) {
    vec2 pa = p - a;
    vec2 ba = b - a;
    float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
    return length(pa - ba * h) - mix(ra, rb, h);
}

// The green look's roots: a few a room, crawling out of the wall and along the floor's edge as the sprites
// draw them: a main root 1.8-2.8 squares long in three slightly crooked strokes, slanting off along the
// wall and tapering to a point, one side root reaching out over the floor, one diving back into the rock
// and a short one; flat mid brown inside a thin ink line (the sprites' \`LINE_W\`), a little wavy. One a cell
// (5 squares) at most, rooted on the wall by the cell's point (so each is whole or not there at all); the
// cells round are looked at too. Measured in the wall's frame here: \`d\` out from it (true only within
// a square or so of a rough wall, where the field still slopes: so they keep to that band), along it
// from the foot of the cell's point.
vec3 caveRoots(vec3 col, vec2 p, float d, vec2 n, float px) {
    // (Only by a wall: away from one the field is flat, \`n\` none and \`d\` no longer a distance.)
    if (d < 0.0 || d > 2.3 || gTrue < 0.01 || dot(n, n) < 0.5) return col;
    vec2 t = vec2(-n.y, n.x);
    float aa = max(px * 0.7, 1e-4);
    float lw = max(0.025, 0.9 * px);
    float dist = 9.0;
    vec2 base = floor(p / 5.0);
    for (int j = -1; j <= 1; j++) {
        for (int i = -1; i <= 1; i++) {
            vec2 cc = base + vec2(float(i), float(j));
            float h = hash21(cc + 61.0);
            if (h < 0.45) continue;
            vec2 c = (cc + 0.2 + 0.6 * vec2(hash21(cc + 7.0), hash21(cc + 13.0))) * 5.0;
            vec2 r = p - c;
            // (The cell's point near the wall here, else no root from it.)
            if (abs(dot(r, n) - d) > 1.8) continue;
            vec2 w = vec2(dot(r, t), d);
            float len = 1.8 + 1.0 * hash21(cc + 19.0);
            if (length(w) > len + 0.6) continue;
            // (A little wavy, as drawn by hand.)
            w += 0.045 * vec2(sin(w.y * 4.1 + h * 23.0), sin(w.x * 3.3 + h * 17.0));
            float dir = hash21(cc + 31.0) < 0.5 ? -1.0 : 1.0;
            float seg = len / 3.0;
            float a0 = dir * (0.8 + 0.3 * hash21(cc + 23.0));
            float a1 = clamp(a0 + dir * 0.15 + 0.4 * (hash21(cc + 29.0) - 0.5), -1.45, 1.45);
            float a2 = clamp(a1 + dir * 0.15 + 0.4 * (hash21(cc + 37.0) - 0.5), -1.5, 1.5);
            vec2 p0 = vec2(0.0, -0.15);
            vec2 p1 = p0 + seg * vec2(sin(a0), cos(a0));
            vec2 p2 = p1 + seg * vec2(sin(a1), cos(a1));
            vec2 p3 = p2 + seg * vec2(sin(a2), cos(a2));
            float dr = min(taperSeg(w, p0, p1, 0.2, 0.14), min(taperSeg(w, p1, p2, 0.14, 0.085), taperSeg(w, p2, p3, 0.085, 0.015)));
            // Side roots: out over the floor from the first joint, back into the rock from the second, and
            // a short one off the first stroke.
            float s1 = a1 - dir * (0.95 + 0.3 * hash21(cc + 41.0));
            float s2 = a2 + dir * (0.7 + 0.3 * hash21(cc + 43.0));
            float s3 = a0 - dir * 0.7;
            vec2 m0 = mix(p0, p1, 0.55);
            dr = min(dr, taperSeg(w, p1, p1 + (0.5 + 0.2 * hash21(cc + 47.0)) * vec2(sin(s1), cos(s1)), 0.09, 0.012));
            dr = min(dr, taperSeg(w, p2, p2 + (0.45 + 0.2 * hash21(cc + 53.0)) * vec2(sin(s2), cos(s2)), 0.07, 0.015));
            dr = min(dr, taperSeg(w, m0, m0 + 0.34 * vec2(sin(s3), cos(s3)), 0.07, 0.012));
            dist = min(dist, dr);
        }
    }
    // (Faded out only past where the field is flat: there \`d\` no longer grows.)
    float keep = clamp(gTrue * 4.0, 0.0, 1.0);
    float cover = (1.0 - smoothstep(-aa, aa, dist)) * keep;
    float inner = (1.0 - smoothstep(-lw - aa, -lw + aa, dist)) * keep;
    col = mix(col, INK, cover * 0.92);
    return mix(col, vec3(0.56, 0.41, 0.25), inner);
}

// Slow ripples on water (0-1): light streaks wavering where two drifting noises cross, and now
// and then a drip's rings spreading. \`px\`: squares a pixel.
float ripples(vec2 p, float px) {
    float n1 = vnoise(p * 1.9 + vec2(uTime * 0.11, uTime * 0.05));
    float n2 = vnoise(p * 2.3 + vec2(-uTime * 0.07, uTime * 0.09) + 17.0);
    float streak = (1.0 - smoothstep(0.0, 0.035, abs(n1 - n2))) * smoothstep(0.35, 0.7, vnoise(p * 0.6 + uTime * 0.02));
    // A drip in some cells of two squares, its two rings spreading and fading.
    vec2 sc = p * 0.5;
    vec2 id = floor(sc);
    float ph = fract(uTime * 0.16 + hash21(id + 1.9));
    float dist = length(fract(sc) - (0.35 + 0.3 * vec2(hash21(id + 3.7), hash21(id + 8.1))));
    float lw = max(0.018, px * 0.6);
    float rings = (1.0 - smoothstep(0.0, lw, abs(dist - ph * 0.3))) + 0.6 * (1.0 - smoothstep(0.0, lw, abs(dist - ph * 0.18)));
    rings *= (1.0 - ph) * step(0.55, hash21(id + 5.3));
    return clamp(streak * 0.55 + rings * 0.8, 0.0, 1.0);
}

// One stone of scree to each cell of a grid \`s\` a square (where a cell's hash is under
// \`cover\`): two tones, its NW half lit, its shadow to the SE, inked.
vec3 screeStone(vec3 col, vec2 p, float s, float seed, float cover, float px) {
    vec2 sc = p * s;
    vec2 id = floor(sc);
    float h = hash21(id + seed);
    if (h >= cover) return col;
    vec2 dv = fract(sc) - (0.4 + 0.2 * vec2(hash21(id + seed + 1.3), hash21(id + seed + 2.7)));
    float a = atan(dv.y, dv.x);
    float r = (0.21 + 0.1 * hash21(id + seed + 4.1)) * (1.0 + 0.16 * sin(a * 3.0 + h * 40.0) + 0.07 * sin(a * 5.0 + h * 17.0));
    float len = length(dv);
    float pw = min(px * s, 0.06);
    col = mix(col, col * 0.5, (1.0 - smoothstep(r - pw, r + 0.07, length(dv + uLight * 0.1))) * 0.4);
    vec3 stone = vec3(0.70, 0.67, 0.62) * (0.82 + 0.3 * hash21(id + seed + 5.5));
    stone *= mix(0.66, 1.12, smoothstep(-0.2, 0.2, dot(dv, uLight) / max(r, 1e-3) + 0.3));
    col = mix(col, stone, 1.0 - smoothstep(r - pw, r + pw, len));
    return mix(col, INK, (1.0 - smoothstep(0.0, max(pw * 1.2, 0.05), abs(len - r))) * 0.55);
}

// Terrain on the floor (uTerrain): shallow water over the floor, deep water, a chasm, a rubble
// slope, each from its mask's iso-0.5 bank (roughened by noise, more in rock than in dressed stone).
vec3 terrain(vec3 col, vec2 q, vec2 p, float px) {
    vec4 t = texture(uTerrain, q / uN);
    gTerr = max(max(t.r, t.g), max(t.b, t.a));
    if (gTerr < 0.02) return col;
    float e = 0.25;
    vec4 gx = (texture(uTerrain, (q + vec2(e, 0.0)) / uN) - texture(uTerrain, (q - vec2(e, 0.0)) / uN)) / (2.0 * e);
    vec4 gy = (texture(uTerrain, (q + vec2(0.0, e)) / uN) - texture(uTerrain, (q - vec2(0.0, e)) / uN)) / (2.0 * e);
    vec4 gl = sqrt(gx * gx + gy * gy);
    float wob = (fbm(p * 1.1 + 11.0) - 0.5) * mix(0.12, 0.34, uRough);
    vec4 d = (t - 0.5) / max(gl, vec4(0.35)) + wob * vec4(1.0, 1.0, 0.8, 1.6);
    float aa = max(px * 0.5, 1e-3);
    if (t.r > 0.02) {
        // Shallow water: the floor seen through it, tinted and dimmer toward the middle; wet
        // stone round it, a light line at the edge, inked.
        float ds = d.x;
        float inside = smoothstep(-aa, aa, ds);
        col *= mix(1.0, 0.78, (1.0 - smoothstep(0.0, 0.2, -ds)) * (1.0 - inside));
        vec3 w = col * vec3(0.55, 0.74, 0.76) + vec3(0.04, 0.10, 0.11);
        w *= mix(1.0, 0.84, smoothstep(0.05, 0.7, ds));
        w += ripples(p, px) * vec3(0.30, 0.36, 0.36);
        col = mix(col, w, inside);
        col = mix(col, vec3(0.80, 0.90, 0.88), (1.0 - smoothstep(0.0, max(aa * 2.0, 0.025), abs(ds - 0.05))) * 0.4 * inside);
        col = mix(col, INK, (1.0 - smoothstep(0.0, aa * 2.0, abs(ds))) * 0.5);
    }
    if (t.g > 0.02) {
        // Deep water: dark, lighter where it shelves up to its edge, shadowed under the NW
        // bank; ripples; a wet glint along its rim, inked.
        float dd = d.y;
        float inside = smoothstep(-aa, aa, dd);
        vec3 w = vec3(0.06, 0.17, 0.25) * (0.85 + 0.3 * vnoise(p * 0.7 + vec2(uTime * 0.03, 0.0)));
        w = mix(vec3(0.17, 0.36, 0.41), w, smoothstep(0.0, 0.45, dd));
        w *= mix(0.62, 1.0, smoothstep(0.3, 0.6, texture(uTerrain, (q + uLight * 0.4) / uN).g));
        w += ripples(p, px) * vec3(0.30, 0.45, 0.50);
        col = mix(col, w, inside);
        col = mix(col, vec3(0.62, 0.80, 0.84), (1.0 - smoothstep(0.0, max(aa * 2.0, 0.03), abs(dd - 0.08))) * 0.55);
        col = mix(col, INK, (1.0 - smoothstep(0.0, aa * 2.4, abs(dd))) * 0.8);
    }
    if (t.b > 0.02) {
        // A chasm: a lip of rock round it lit as it faces the NW light, the rock face below it
        // (strata along the edge) falling into black; inked bold at the drop.
        float dc = d.z;
        float inside = smoothstep(-aa, aa, dc);
        vec2 nc = vec2(gx.b, gy.b);
        nc = length(nc) > 1e-4 ? normalize(nc) : vec2(0.0);
        float face = clamp(0.55 + 0.7 * dot(nc, uLight), 0.2, 1.2);
        float lipW = 0.11 + 0.08 * vnoise(p * 2.7 + 5.0);
        float lip = (1.0 - smoothstep(lipW - aa, lipW + aa, -dc)) * (1.0 - inside);
        vec3 lipCol = vec3(0.60, 0.57, 0.52) * (0.85 + 0.3 * vnoise(p * 4.0)) * mix(0.8, 1.15, smoothstep(-0.5, 0.5, dot(nc, uLight)));
        col = mix(col, lipCol, lip * 0.9);
        col = mix(col, INK, (1.0 - smoothstep(0.0, aa * 1.6, abs(dc + lipW))) * 0.55);
        vec3 rf = rockMass(p * 1.7, 0.0) * 2.0 * face;
        rf = mix(rf, rf * 0.5, seam(fract(dc * 4.0 + 0.6 * vnoise(p * 1.5)), 0.06));
        col = mix(col, mix(rf, vec3(0.012, 0.01, 0.008), smoothstep(0.08, 0.75, dc)), inside);
        col = mix(col, INK, (1.0 - smoothstep(0.0, aa * 2.4, abs(dc))) * 0.95);
    }
    if (t.a > 0.02) {
        // A rubble slope: dust over the floor, then scree, small stones spilling out past the
        // big ones at its edge.
        float dr = d.w;
        float cover = smoothstep(-0.25, 0.3, dr);
        // (Over a ramp, thinner: its slope drawn under shows through.)
        float thin = 1.0 - 0.6 * gRamp;
        col = mix(col, vec3(0.56, 0.53, 0.48) * (0.85 + 0.25 * vnoise(p * 5.0)), cover * 0.3 * (1.0 - 0.75 * gRamp));
        col = screeStone(col, p + 0.37, 2.6, 9.0, smoothstep(-0.45, 0.1, dr) * 0.3 * thin, px);
        col = screeStone(col, p, 1.5, 0.0, cover * 0.4 * thin, px);
    }
    return col;
}

// A mycelium carpet (uCave.g): a low fungal lawn pooled over the floor from its mask's iso-0.5 edge,
// wobbled by noise (so it follows no squares): one flat pale dun-green, a touch deeper along its
// edge, a faint shade just outside it.
vec3 fungalMat(vec3 col, vec2 q, vec2 p, float px) {
    float e = 0.25;
    float m = texture(uCave, q / uN).g;
    vec2 gm = vec2(texture(uCave, (q + vec2(e, 0.0)) / uN).g - m, texture(uCave, (q + vec2(0.0, e)) / uN).g - m) / e;
    if (m < 0.02) return col;
    float aa = max(px * 0.5, 1e-3);
    float ds = (m - 0.5) / max(length(gm), 0.35) + (vnoise(p * 0.9 + 23.0) - 0.5) * 0.3 + (vnoise(p * 2.6 + 5.0) - 0.5) * 0.1;
    float inside = smoothstep(-aa, aa, ds);
    col *= 1.0 - 0.1 * (1.0 - smoothstep(0.0, 0.14, -ds)) * (1.0 - inside);
    vec3 lawn = mix(vec3(0.55, 0.58, 0.45), min(col * 1.08, vec3(1.0)), 0.35);
    // (Its edge a soft slightly deeper band, fading in over a quarter square, and a thin darker rim line.)
    lawn = mix(lawn * 0.9, lawn, smoothstep(0.0, 0.28, ds));
    lawn = mix(lawn, lawn * 0.62, (1.0 - smoothstep(0.0, max(aa * 2.0, 0.035), abs(ds - 0.025))) * 0.85);
    // The mycelium: dark root-brown threads webbed over it in patches (two noises' ridges), none at its edge.
    float deep = smoothstep(0.08, 0.3, ds);
    float web = max(1.0 - smoothstep(0.008, 0.028, abs(vnoise(p * 2.7 + 11.0) - 0.5)), (1.0 - smoothstep(0.006, 0.022, abs(vnoise(p * 5.9 + 3.0) - 0.5))) * 0.7);
    lawn = mix(lawn, vec3(0.36, 0.33, 0.24), web * smoothstep(0.42, 0.6, vnoise(p * 0.6 + 31.0)) * deep * 0.8);
    // Clumps of tiny mushrooms: to some cells of a coarse jittered grid a clump, in it the caps of a
    // fine jittered grid (a dark ring, a flat cap in the clump's own tone, a pale dot on its lit side).
    vec2 gc = p / 1.25;
    vec2 gi = floor(gc);
    vec2 cen = (gi + 0.3 + 0.4 * vec2(hash21(gi + 3.1), hash21(gi + 7.7))) * 1.25;
    float clump = step(0.38, hash21(gi + 12.3)) * (1.0 - smoothstep(0.2, 0.38, length(p - cen) + 0.12 * (vnoise(p * 4.0) - 0.5))) * deep;
    vec2 sc = p * 4.2;
    vec2 cid = floor(sc);
    vec2 dv = fract(sc) - (vec2(hash21(cid + 41.0), hash21(cid + 43.7)) * 0.4 + 0.3);
    float r = 0.15 + 0.1 * hash21(cid + 47.3);
    float cap = step(0.35, hash21(cid + 45.1)) * step(0.35, clump);
    float ca = max(px * 4.2 * 0.6, 0.015);
    vec3 tone = mix(vec3(0.83, 0.74, 0.55), vec3(0.72, 0.47, 0.36), step(0.5, hash21(gi + 19.9)));
    // (Inked round as the sprites are: \`LINE_W\` of the outline's own ink.)
    lawn = mix(lawn, vec3(0.114, 0.102, 0.078), (1.0 - smoothstep(r + 0.105 - ca, r + 0.105 + ca, length(dv))) * cap);
    lawn = mix(lawn, tone, (1.0 - smoothstep(r - ca, r + ca, length(dv))) * cap);
    lawn = mix(lawn, min(tone * 1.2, vec3(1.0)), (1.0 - smoothstep(r * 0.35 - ca, r * 0.35 + ca, length(dv + uLight * r * 0.3))) * cap);
    return mix(col, lawn, inside);
}

// The sprites' outline weights (squares): a shape's outline, a part's.
const float OUT_W = 0.045;
const float LINE_W = 0.025;

// \`c\` stepped in value by \`dv\`, in the square root of its luminance, so that one step reads alike
// on pale flags and dark basalt: ledges take their tops (lighter), faces (mid) and shadows (darker)
// from the theme's own floor tone.
vec3 valueStep(vec3 c, float dv) {
    float y = max(dot(c, vec3(0.3, 0.59, 0.11)), 1e-3);
    float v0 = sqrt(y);
    float v = clamp(v0 + dv, min(v0, 0.03), max(v0, 0.97));
    return min(c * (v * v / y), vec3(1.0));
}

// How dark a floor tone is (1 dark basalt, 0 brown cave rock and paler): on dark floors a ledge's
// top steps up further and its face and shadow further down, so it reads as boldly as in the caves.
float darkness(vec3 c) {
    return 1.0 - smoothstep(0.5, 0.64, sqrt(max(dot(c, vec3(0.3, 0.59, 0.11)), 1e-3)));
}

// A cliff face \`down\` squares below its lip (\`n\`: toward the high side), \`faceW\` wide, stepped down
// from \`base\` (the floor below): a mid tone by how it meets the light, in a few big slanting facets,
// darker toward its foot; broken rock strokes down the fall line, tapered at both ends, of varied
// length and spacing, many starting below the lip (so never even rungs). Along the edge by the
// foot's place (a built edge's x + y; natural rock's the diagonal running most along it).
vec3 cliffFace(vec3 base, vec2 q, vec2 n, float down, float faceW, float px, float aa) {
    float toward = dot(n, normalize(uLight));
    // (The high side toward the light: the face looks away from it, darkest.)
    // (On a dark floor a step further down, but never so near the ink that its strokes are lost.)
    float lit = (toward > 0.35 ? -0.2 : toward > -0.35 ? -0.15 : -0.1) - 0.06 * darkness(base);
    float floorV = 0.36 - sqrt(max(dot(base, vec3(0.3, 0.59, 0.11)), 1e-3));
    vec2 foot = q + n * down;
    vec2 t = vec2(-n.y, n.x);
    float a1 = abs(t.x + t.y);
    float a2 = abs(t.x - t.y);
    bool first = uSquare > 0.5 || a1 >= a2;
    float along = first ? foot.x + foot.y : foot.x - foot.y;
    float rate = uSquare > 0.5 ? 1.0 : max(max(a1, a2), 0.5);
    float k = clamp(down / max(faceW, 1e-3), 0.0, 1.0);
    // Facets: planes of uneven width, slanting down the face.
    float fu = along / rate / 0.55 + 0.6 * down;
    float fid = floor(fu + 0.45 * hash21(vec2(floor(fu * 0.5), 5.1)));
    vec3 fc = valueStep(base, max(lit + 0.05 * (hash21(vec2(fid, 2.9)) - 0.5) - 0.08 * k * k, min(floorV, -0.1)));
    // Strokes: one in most cells along the edge, at a jittered place, slanting a little.
    const float GAP = 0.16;
    float u = along / GAP;
    float id = floor(u);
    float h1 = hash21(vec2(id, 7.7));
    float h2 = hash21(vec2(id, 1.3));
    float h3 = hash21(vec2(id, 3.1));
    float h4 = hash21(vec2(id, 9.4));
    float start = faceW * (h4 < 0.45 ? 0.0 : 0.45 * (h4 - 0.45));
    float len = faceW * (0.3 + 0.65 * h1);
    float sAt = (down - start) / max(len, 1e-3);
    float off = abs((fract(u) - 0.5 - 0.7 * (h2 - 0.5)) * GAP / rate - (h3 - 0.5) * 0.4 * (down - start));
    float hw = LINE_W * 0.6 * clamp(1.0 - sAt, 0.0, 1.0) * clamp(sAt * 5.0, 0.0, 1.0);
    float stroke = (1.0 - smoothstep(hw - aa * 0.5, hw + aa * 0.5, off)) * smoothstep(0.15 * px, 0.6 * px, hw) * step(0.3, fract(h3 * 7.13));
    // (Gone where strokes would crowd within a few pixels, or the face is only a few pixels wide; and
    // on a step's riser, under 0.15 square: plain, only darker at its foot.)
    stroke *= smoothstep(2.5, 4.0, GAP / max(px, 1e-5)) * smoothstep(5.0, 9.0, faceW / max(px, 1e-5)) * smoothstep(0.13, 0.17, faceW);
    return mix(fc, INK, stroke * 0.7);
}

// A built site's ledge face (a gallery's, a stage's, a sunken arena's wall): a dressed stone wall
// seen from above, in one flat tone (\`gFace\`) about the floor's value, lighter where it faces the
// light and a little darker where it looks away (never near the ink), so the lighter top, the lip,
// the face and the soft shadow past it read as a walkway's edge dropping to the floor below, not a
// trough. Its blocks in courses (two on a tall face) in running bond, the joints a darker stone
// tone, not ink. (Risers under 0.15 square, a dais's or a step's: plain, the lip their only line.)
vec3 builtFace(vec2 q, vec2 n, float down, float faceW, float px, float aa) {
    float toward = dot(n, normalize(uLight));
    float k = clamp(down / max(faceW, 1e-3), 0.0, 1.0);
    vec3 fc = valueStep(gFace, mix(0.06, -0.03, smoothstep(-0.6, 0.6, toward)) + 0.02 * (1.0 - k));
    float big = smoothstep(0.13, 0.17, faceW) * smoothstep(6.0, 9.0, faceW / max(px, 1e-5));
    float courses = faceW > 0.3 ? 2.0 : 1.0;
    float ck = k * courses;
    vec2 edge = q + n * down;
    float u = (edge.x + edge.y) / 0.5 + 0.5 * floor(ck);
    float hw = max(0.009, 0.5 * px);
    float dj = abs(fract(u + 0.5) - 0.5) * 0.5;
    float joint = (1.0 - smoothstep(hw - aa * 0.5, hw + aa * 0.5, dj)) * smoothstep(5.0, 8.0, 0.5 / max(px, 1e-5));
    float dc = abs(fract(ck + 0.5) - 0.5) * faceW / courses;
    float course = courses > 1.5 ? 1.0 - smoothstep(hw - aa * 0.5, hw + aa * 0.5, dc) : 0.0;
    return mix(fc, valueStep(fc, -0.16), max(joint, course) * 0.8 * big);
}

// How much lighter a raised floor's top is (a value step, \`valueStep\`), by its height (ft): 2.5 ft
// a touch, 5 ft clearly, 10 ft more, less a foot above that.
float topStep(float ft) {
    return ft > 0.05 ? 0.011 * min(ft, 10.0) + 0.005 * max(ft - 10.0, 0.0) : 0.0;
}

// The face below a lip (squares), for a drop (ft): 2.5 ft 0.1, 5 ft 0.25, 10 ft 0.5, 20 ft 0.8.
float faceWidth(float drop) {
    float w = 0.04 * min(drop, 2.5) + 0.06 * clamp(drop - 2.5, 0.0, 2.5) + 0.05 * clamp(drop - 5.0, 0.0, 5.0) + 0.03 * max(drop - 10.0, 0.0);
    return min(w, 0.8);
}

// Ledges and steps (uLift, \`l\` its texel here), along every edge between floor heights: the high
// side's lip inked at the sprites' outline weight; the cliff face below it (\`cliffFace\`), wider the
// higher the drop; the shadow it casts on the floor below, flat with a soft end, longer and darker
// for bigger drops, strongest away from the light. Toward a ramp (\`l.b\` falling to 0 at it) the
// cliff ends: the lip, at full weight, stops just short of it, the face and shadow narrow to nothing. Natural
// rock's edges wobble as its walls do; built sites' run straight along the squares. First the top
// lightened by its height (\`hf\`, ft; near a natural edge, where the field blurs it, the height a
// little way off on this pixel's own side), so the faces and shadows step down from the floor's tone.
vec3 ledgeEdge(vec3 col, vec4 l, vec2 q, vec2 p, float px, float hf) {
    float r0 = (l.r * 255.0 - 128.0) / 63.5;
    float dk = darkness(col);
    if (r0 > 0.3 || r0 < -1.9 || l.b < 0.01) return valueStep(col, topStep(hf) * (1.0 + 0.8 * dk) * (uSquare > 0.5 ? 1.35 : 1.0));
    // (Toward the high side, from the field's slope.)
    float e = 0.125;
    vec2 g = vec2(texture(uLift, (q + vec2(e, 0.0)) / uN).r, texture(uLift, (q + vec2(0.0, e)) / uN).r) - l.r;
    g *= 255.0 / 63.5 / e;
    float gl = length(g);
    vec2 n = gl > 1e-4 ? g / gl : vec2(0.0);
    float r = r0;
    if (uSquare < 0.5) {
        r0 /= max(gl, 0.35);
        r = r0 + uRough * ((fbm(p * 1.1 + 21.0) - 0.5) * 0.16 + (vnoise(p * 4.3 + 8.0) - 0.5) * 0.05);
    }
    if (uSquare < 0.5) hf = field(q + n * (r0 > 0.0 ? 0.7 : -0.7)).b * 20.0;
    // (Built sites' tops a step lighter again: their floors are darker and busier than cave rock.)
    float topK = (1.0 + 0.8 * dk) * (uSquare > 0.5 ? 1.35 : 1.0);
    col = valueStep(col, topStep(hf) * topK);
    float drop = l.g * 20.0;
    // (Only where the floor really drops: a crossing with no rise is where two floors of one height meet
    // far from any edge, e.g. inside a terrace between a lower and a higher floor; no lip there.)
    float s = l.b * smoothstep(0.1, 0.45, drop);
    float aa = max(px * 0.7, 1e-4);
    float down = -r;
    float faceW = faceWidth(drop) * s;
    // The shadow on the floor below (fac > 0: the high side lies toward the light).
    float fac = smoothstep(-0.3, 0.7, dot(n, normalize(uLight)));
    float shLen = min(0.95, 0.15 + 0.05 * drop) * mix(0.6, 1.0, fac) * s;
    float shV = min(0.34, 0.12 + 0.015 * drop) * mix(0.55, 1.0, fac) * (1.0 + 0.4 * dk);
    float sh = smoothstep(-aa, aa, down) * (1.0 - smoothstep(faceW + shLen * 0.55, faceW + shLen, down));
    // (Built: a short soft shadow on the floor below only, strongest at the face's foot and fading
    // out, slight where the face is lit; darker than the face but never near the ink.)
    if (uSquare > 0.5) {
        shLen = min(0.42, 0.1 + 0.032 * drop) * mix(0.5, 1.0, fac) * s;
        shV = min(0.13, 0.06 + 0.007 * drop) * mix(0.25, 1.0, fac) * (1.0 + 0.2 * dk);
        float st = clamp((down - faceW) / max(shLen, 1e-3), 0.0, 1.0);
        sh = smoothstep(faceW - aa, faceW + aa, down) * (1.0 - st) * (1.0 - st);
    }
    vec3 floorCol = col;
    col = mix(col, valueStep(col, -shV), sh * min(1.0, s * 2.0));
    float inFace = smoothstep(-aa * 0.5, aa * 0.5, down) * (1.0 - smoothstep(faceW - aa * 0.5, faceW + aa * 0.5, down));
    if (uSquare > 0.5) gLedge = max(gLedge, max(inFace, sh) * smoothstep(0.12, 0.3, s));
    if (inFace > 0.0) col = mix(col, uSquare > 0.5 ? builtFace(q, n, -r0, faceW, px, aa) : cliffFace(floorCol, q, n, -r0, faceW, px, aa), inFace);
    // The lip, at full weight up to just short of a ramp, where it ends (bolder on built sites'
    // straight edges, which have no rough wall line to carry them).
    float lw = max(OUT_W * (uSquare > 0.5 ? 1.3 : 1.0), (uSquare > 0.5 ? 1.5 : 1.2) * px);
    float lip = smoothstep(-aa * 0.5, aa * 0.5, r) * (1.0 - smoothstep(lw - aa * 0.5, lw + aa * 0.5, r));
    return mix(col, INK, lip * 0.95 * smoothstep(0.12, 0.3, s));
}

// A ramp (a rubble slope joining two floors; uLift's alpha \`t\` how far up it, 0 at the lower floor's
// edge, 1 at the higher's; its own texel's green the rise between them, its low 3 bits the way up):
// its floor graded from the low floor's tone at its foot to the high one's at its top (\`hf\`, the
// blurred height, half-grades it already) and shaded as it meets the light, with short strokes down
// the fall line from its top edge, broad there and tapering to a point (as the region map's
// hachures), so which way is up reads at a glance. (One fetch more, of its own texel, exact.)
vec3 rampSlope(vec3 col, vec4 l, vec2 q, float px, float hf) {
    float t = clamp((l.a * 255.0 - 1.0) / 254.0, 0.0, 1.0);
    ivec2 sz = textureSize(uLift, 0);
    vec4 e = texelFetch(uLift, clamp(ivec2(floor(q / uN * vec2(sz))), ivec2(0), sz - 1), 0);
    // (A ramp texel's strength is 0; just outside one, only its tone, from the filtered rise.)
    float own = step(e.b, 0.5 / 255.0);
    float code = floor(e.g * 255.0 + 0.5);
    float way = mod(code, 8.0);
    float rise = mix(l.g, (code - way) / 255.0, own) * 20.0;
    vec2 dir = vec2(cos(way * 0.7853982), sin(way * 0.7853982));
    // (Rising toward the light it faces away from it: a little darker.)
    float shade = -0.04 * dot(dir, normalize(uLight)) * own;
    vec3 c = valueStep(col, topStep(hf + (t - 0.5) * 0.5 * rise) * (1.0 + 0.8 * darkness(col)) + shade);
    const float GAP = 0.24;
    float u = dot(q, vec2(-dir.y, dir.x)) / GAP;
    float id = floor(u);
    float h1 = hash21(vec2(id, 4.3));
    float h2 = hash21(vec2(id, 8.1));
    float h3 = hash21(vec2(id, 2.2));
    float len = 0.4 + 0.35 * h1;
    float sAt = (1.0 - t) / len;
    float off = (fract(u) - 0.5 - 0.5 * (h2 - 0.5)) * GAP - (h3 - 0.5) * 0.2 * (1.0 - t);
    float hw = 0.5 * max(0.05, 1.6 * px) * clamp(1.0 - sAt, 0.0, 1.0);
    float aa = max(px * 0.7, 1e-4);
    float stroke = (1.0 - smoothstep(hw - aa * 0.5, hw + aa * 0.5, abs(off))) * step(0.2, fract(h3 * 5.31));
    stroke *= smoothstep(2.0, 0.8, sAt) * smoothstep(3.0, 5.0, GAP / max(px, 1e-5)) * step(0.5, rise) * own;
    return mix(c, INK, stroke * 0.8);
}

// The floor's height drawn (\`ledgeEdge\`), and over a ramp its slope (\`rampSlope\`).
vec3 ledges(vec3 col, vec4 l, vec2 q, vec2 p, float px, float hf) {
    vec3 c = ledgeEdge(col, l, q, p, px, hf);
    gRamp = step(0.5 / 255.0, l.a) * (1.0 - smoothstep(0.03, 0.2, l.b));
    if (gRamp > 0.0) c = mix(c, rampSlope(col, l, q, px, hf), gRamp);
    return c;
}

void main() {
    vec2 q = vUV * (uN + 2.0 * uGrow) - uGrow;
    vec2 p = q + uOrigin;
    // (Squares a pixel.)
    float px = length(fwidth(q));
    gPx = px;
    int style = int(uTheme + 0.5);
    // Squares to the nearest floor: past where the rock has faded out, nothing.
    float far = texture(uDist, (q + DIST_PAD) / (uN + 2.0 * DIST_PAD)).r * DIST_MAX;
    if (far > 4.2) {
        finalColor = vec4(0.0);
        return;
    }
    vec4 here = field(q);
    // Ledges and steps.
    vec4 lift = vec4(0.5, 0.0, 0.0, 0.0);
    if (uHasLift > 0.5) lift = texture(uLift, q / uN);
    float d;
    vec2 n;
    if (uSquare > 0.5) {
        boxField(q, d, n);
    } else {
        // Signed distance to the wall (squares, + on the floor) from the blurred floor field.
        float e = 0.25;
        vec2 grad = vec2(field(q + vec2(e, 0.0)).r - field(q - vec2(e, 0.0)).r, field(q + vec2(0.0, e)).r - field(q - vec2(0.0, e)).r) / (2.0 * e);
        d = (here.r - 0.5) / max(length(grad), 0.35);
        gTrue = smoothstep(0.12, 0.3, length(grad));
        // Rock juts out and bites in (caves); dressed stone stays nearly straight.
        d += uRough * ((fbm(p * 0.8 + 3.0) - 0.5) * 0.75 + (vnoise(p * 3.7) - 0.5) * 0.25 + (vnoise(p * 9.0) - 0.5) * 0.08);
        n = length(grad) > 1e-4 ? normalize(grad) : vec2(0.0);
    }
    // Near shaped rooms and caverns: the floor drawn from them too (the farther in wins).
    int won = 0;
    vec3 look = vec3(0.0);
    float rough = uRough;
    // (Where the floor's edge casts its shadow from: the floor there.)
    vec2 qs = q + uLight * 0.45;
    float lit = field(qs).r;
    ivec2 s0 = clamp(ivec2(floor(q)), ivec2(0), ivec2(uN) - 1);
    // (Only on a shape's squares or those next to one: uCells.g is 0 elsewhere.)
    if ((uShapeCount > 0.5 || uCaverns > 0.5) && texelFetch(uCells, s0, 0).g > 0.5 / 255.0) {
        // The shapes round (four at most), a cavern among them.
        int slots[4] = int[4](0, 0, 0, 0);
        int found = 0;
        bool cave = false;
        for (int j = -1; j <= 1; j++) {
            for (int i = -1; i <= 1; i++) {
                ivec2 c = s0 + ivec2(i, j);
                if (any(lessThan(c, ivec2(0))) || any(greaterThanEqual(c, ivec2(uN)))) continue;
                int g = int(texelFetch(uCells, c, 0).g * 255.0 + 0.5);
                if (g == 255) cave = true;
                if (g == 0 || g >= 254 || found == 4) continue;
                bool seen = false;
                for (int m = 0; m < 4; m++) seen = seen || (m < found && slots[m] == g);
                if (!seen) {
                    slots[found] = g;
                    found++;
                }
            }
        }
        for (int k = 0; k < 4; k++) {
            if (k >= found) break;
            int slot = slots[k];
            vec2 lo;
            vec2 hi;
            vec3 lk;
            shapeSlot(slot, lo, hi, lk);
            int code = int(lk.x);
            float ds = shapeIn(code, q, lo, hi);
            lit = max(lit, smoothstep(-0.05, 0.05, shapeIn(code, qs, lo, hi)));
            if (ds > d) {
                float e = 0.03;
                vec2 gs = vec2(shapeIn(code, q + vec2(e, 0.0), lo, hi) - shapeIn(code, q - vec2(e, 0.0), lo, hi), shapeIn(code, q + vec2(0.0, e), lo, hi) - shapeIn(code, q - vec2(0.0, e), lo, hi));
                d = ds;
                gTrue = 1.0;
                n = length(gs) > 1e-6 ? normalize(gs) : vec2(0.0);
                won = slot;
                look = lk;
            }
        }
        if (cave && all(greaterThanEqual(q, vec2(0.0))) && all(lessThan(q, uN))) {
            float e = 0.25;
            float c0 = texture(uCave, q / uN).r;
            vec2 gc = vec2(texture(uCave, (q + vec2(e, 0.0)) / uN).r - texture(uCave, (q - vec2(e, 0.0)) / uN).r, texture(uCave, (q + vec2(0.0, e)) / uN).r - texture(uCave, (q - vec2(0.0, e)) / uN).r) / (2.0 * e);
            float dc = (c0 - 0.5) / max(length(gc), 0.35);
            dc += (fbm(p * 0.8 + 3.0) - 0.5) * 0.75 + (vnoise(p * 3.7) - 0.5) * 0.25 + (vnoise(p * 9.0) - 0.5) * 0.08;
            lit = max(lit, smoothstep(0.35, 0.6, texture(uCave, qs / uN).r));
            if (dc > d) {
                d = dc;
                gTrue = smoothstep(0.12, 0.3, length(gc));
                n = length(gc) > 1e-4 ? normalize(gc) : vec2(0.0);
                won = 255;
                rough = 1.0;
            }
        }
    }
    float aa = max(fwidth(d), 1e-4);

    vec3 col;
    float alpha;
    float rim = mix(0.16, 0.3, rough);
    // (A dwarven hall's walls are thick: a wider coping, inked on both sides.)
    if (style == 1 && rough < 0.2) rim = 0.3;
    if (d < 0.0) {
        // Rock: the wall's top edge lit from the NW, then the rock hatched beside the walls,
        // fading out beyond (the map above shows round the site). (Near the wall its depth is
        // the wall's own; farther out, from uDist.)
        float depth = mix(-d, far, smoothstep(0.6, 1.4, far));
        float cut;
        float ra;
        vec3 r = hatchedRock(p, depth, px, cut, ra);
        float face = clamp(0.55 + 0.6 * dot(n, uLight), 0.25, 1.15);
        // (Natural rock's lip in the site's own rock: caves as they were.)
        vec3 lip = rockMass(p * 1.3, 0.0) * 1.55 * face * (uRock / vec3(0.29, 0.27, 0.245));
        // (Ice: a flat pale-blue edge, shaded by the light, in place of the dark rock's.)
        if (uLook > 3.5) lip = mix(uRock * 1.2, vec3(0.88, 0.94, 0.98), 0.55) * (0.8 + 0.3 * face);
        float edge = rim;
        if (rough < 0.2) {
            // Dressed stone coping on built walls, by the site's style.
            vec2 b;
            vec2 g;
            float jw = 0.06;
            float jk = 0.5;
            if (style == 2) {
                // Rough ashlar: uneven blocks, each course shifted its own way, wavering joints,
                // a ragged edge toward the rock.
                b = q * vec2(1.3, 1.7);
                b.x += hash21(vec2(floor(b.y), 2.7)) + 0.3 * (vnoise(p * 2.1) - 0.5);
                b.y += 0.15 * (vnoise(p * 2.3 + 7.0) - 0.5);
                g = fract(b);
                jw = 0.09;
                edge = rim + 0.1 * (vnoise(p * 2.7 + 1.0) - 0.5);
            } else if (style == 5) {
                // Brick: stretchers in running bond.
                b = q * vec2(2.2, 4.4);
                b.x += 0.5 * mod(floor(b.y), 2.0);
                g = fract(b);
                jw = 0.1;
                jk = 0.4;
            } else {
                float k = style == 1 ? 0.8 : style == 6 ? 1.0 : 1.6;
                b = q * k;
                g = fract(b + 0.5 * mod(floor(b.yx), 2.0));
                jk = style == 6 ? 0.22 : style == 4 ? 0.3 : style == 7 ? 0.0 : style == 1 ? 0.85 : 0.5;
                jw = style == 1 ? 0.14 : 0.06;
            }
            float joint = 1.0 - smoothstep(0.0, jw, min(min(g.x, 1.0 - g.x), min(g.y, 1.0 - g.y)));
            vec3 cop = uCoping * (0.85 + 0.25 * hash21(floor(b)));
            if (style == 2) {
                // (A few blocks chipped dark.)
                cop *= hash21(floor(b) + 5.5) < 0.2 ? 0.78 : 1.0;
            } else if (style == 4) {
                // (Dust over it.)
                cop = mix(cop, vec3(0.76, 0.73, 0.66), smoothstep(0.45, 0.8, vnoise(p * 1.7)) * 0.4);
            } else if (style == 5) {
                // (Damp, green toward the floor.)
                cop = mix(cop, cop * vec3(0.62, 0.84, 0.5), max(smoothstep(0.4, 0.75, vnoise(p * 0.9)) * 0.6, (1.0 - smoothstep(0.02, 0.2, -d)) * 0.9));
            } else if (style == 7) {
                // (Packed earth: no joints, lumpy.)
                cop = uCoping * (0.82 + 0.3 * vnoise(p * 1.6));
            }
            // (Lit, toned down: a pale coping would be the brightest thing in the room.)
            lip = mix(cop * face * (1.0 - 0.15 * smoothstep(0.7, 1.15, face)), INK, joint * jk);
        }
        col = mix(lip, r, smoothstep(-edge, -edge - 0.12, d));
        if (style == 1 && rough < 0.2) col = mix(col, INK, (1.0 - smoothstep(0.0, aa * 1.6, abs(d + rim))) * 0.75);
        // (Ice rock reaches a little farther before it fades, filling the pockets between rooms.)
        float fade = uLook > 3.5 ? 3.1 : 2.2;
        alpha = ra * (1.0 - smoothstep(fade, fade + 1.0, depth + cut));
        // (Dressed coping is solid stone, not see-through as the hatched rock beyond it is: else the
        // map above showed through a lit wall's top as a pale haze, and round an outer corner as a
        // smeared wedge.)
        if (rough < 0.2) alpha = mix(1.0, alpha, smoothstep(-edge, -edge - 0.12, d));
    } else {
        ivec2 s = clamp(ivec2(floor(q)), ivec2(0), ivec2(uN) - 1);
        vec4 cell = texelFetch(uCells, s, 0) * 255.0;
        if (won > 0 && won < 255) {
            // A shaped room's floor, wherever its shape reaches.
            // (A sunken arena's sand keeps its squares.)
            cell = vec4(cell.r > 11.5 && cell.a > 0.5 ? 12.0 : look.y, 0.0, look.z, 255.0);
        } else if (won == 255) {
            cell = vec4(0.0, 255.0, cell.b, 255.0);
        } else if (cell.a < 0.5) {
            // A smoothed edge reaching into a rock square: the floor next to it.
            cell = texelFetch(uCells, clamp(s + ivec2(round(n)), ivec2(0), ivec2(uN) - 1), 0) * 255.0;
            // (That floor may lie past the section's edge: sewers are all brick.)
            // (The city's stonework is on the rock too.)
            if (cell.a < 0.5 && uPad > 0.5) cell = vec4(3.0, 0.0, cell.b, 255.0);
        }
        int mat = int(cell.r + 0.5);
        col = floorColor(mat, q, p, cell.b);
        if (style == 4) {
            // Dust on a tomb's flags, drifted against the walls.
            float dust = smoothstep(0.5, 0.9, vnoise(p * 0.6 + 40.0) + 0.35 * (1.0 - smoothstep(0.0, 1.2, d)));
            col = mix(col, vec3(0.75, 0.71, 0.63), dust * 0.35 * step(3.5, float(mat)));
        } else if (style == 2) {
            // A fallen fortress's flags, cracked.
            col = mix(col, col * 0.7, seam(vnoise(p * 0.7 + 17.0), 0.012) * 0.8 * step(3.5, float(mat)));
        } else if (style == 3) {
            // The cult's floor, a dark red stain spreading here and there.
            col = mix(col, col * vec3(0.86, 0.7, 0.68), smoothstep(0.55, 0.8, vnoise(p * 0.4 + 23.0)) * 0.5 * step(3.5, float(mat)));
        }
        if (uLook > 0.5 && uLook < 3.5) col = cave_look(col * uTint, p, d, n);
        if (mat <= 2) {
            // Natural floors: uneven rock lit from the NW, loose stones, rubble at the wall foot.
            float b0 = vnoise(p * 0.7);
            vec2 bg = vec2(vnoise(p * 0.7 + vec2(0.12, 0.0)) - b0, vnoise(p * 0.7 + vec2(0.0, 0.12)) - b0);
            // (Softly: clamped hard, its lit and shaded sides met in straight-edged bands along the noise's lattice.)
            float rl = dot(bg, uLight) / 0.06;
            col *= 1.0 + 0.15 * rl / sqrt(1.0 + rl * rl);
            vec2 sc = q * 1.7;
            vec2 cid = floor(sc);
            vec2 off = vec2(hash21(cid), hash21(cid + 7.3)) * 0.6 + 0.2;
            float pr = 0.09 + 0.08 * hash21(cid + 3.1);
            vec2 dv = fract(sc) - off;
            if (hash21(cid + 1.7) > 0.72) {
                float stone = 1.0 - smoothstep(pr - 0.03, pr, length(dv));
                float shade = 1.0 - smoothstep(pr * 0.4, pr + 0.06, length(dv + uLight * pr * 0.6));
                col = mix(col, col * 0.55, (1.0 - smoothstep(pr, pr + 0.07, length(dv - uLight * 0.05))) * 0.6);
                col = mix(col, col * (1.05 + 0.25 * shade), stone);
            }
            float foot = (1.0 - smoothstep(0.05, 0.6, d)) * rough;
            float rub = smoothstep(0.45, 0.75, vnoise(p * 4.5 + 13.0));
            col = mix(col, mix(col * 0.6, col * 1.2, vnoise(p * 9.0)), foot * rub * 0.8);
        }
        // Raised floors: tops lighter by their height; their edges' lips, faces and shadows.
        float hf = here.b * 20.0;
        if (uSquare > 0.5) {
            vec3 boss = uStone * vec3(0.76, 0.71, 0.74);
            gFace = mat == 7 ? vec3(0.70, 0.68, 0.65) : mat == 10 ? vec3(0.30, 0.28, 0.30) : mat == 5 || mat == 12 ? boss : mat == 9 ? col : uStone * 0.92;
        }
        if (uHasLift > 0.5) col = ledges(col, lift, q, p, px, hf);
        else col = valueStep(col, topStep(hf));
        // Mycelium carpets; water, chasms, rubble slopes.
        if (uMat > 0.5) col = fungalMat(col, q, p, px);
        if (uHasTerrain > 0.5) col = terrain(col, q, p, px);
        // Against the walls: ambient occlusion and the shadow cast from the NW.
        // (A built gallery's top, up by the wall's head, keeps only a thin band of it and none of the
        // wall's cast shadow: else a strip a square wide is all shade and its lighter top is lost.)
        float up = uSquare > 0.5 ? max(smoothstep(2.0, 8.0, hf), gLedge) : 0.0;
        col *= mix(0.6 + 0.4 * smoothstep(0.0, 0.75, d), 0.9 + 0.1 * smoothstep(0.0, 0.2, d), up);
        col *= mix(mix(0.66, 1.0, smoothstep(0.35, 0.6, lit)), 1.0, up);
        // (Roots over the wall's shade, so they keep their tone; not over water, a chasm or a slope.)
        if (uLook > 0.5 && uLook < 1.5) col = mix(col, caveRoots(col, p, d, n, px), (1.0 - smoothstep(0.02, 0.3, gTerr)) * (1.0 - gRamp));
        // Liquid down the channel.
        float l = here.g;
        if (uLiquid > 0.5) {
            float lw = max(fwidth(l), 1e-3);
            float inside = smoothstep(0.5 - lw, 0.5 + lw, l);
            vec3 liq;
            if (uLiquid < 1.5) {
                // Sewage, painted: three flat tones (darker down the middle), a few soft strokes
                // drifting downstream, floating scum and the odd bit of debris, foam where runs
                // meet or end; slime and damp brick along its edge and the wall foot, puddles.
                float wob = vnoise(p * 0.8 + 31.0);
                float lt = l + 0.03 * (wob - 0.5);
                float sw = max(lw, 0.006);
                liq = mix(vec3(0.32, 0.37, 0.20), vec3(0.26, 0.31, 0.16), smoothstep(0.565 - sw, 0.565 + sw, lt));
                liq = mix(liq, vec3(0.21, 0.26, 0.13), smoothstep(0.625 - sw, 0.625 + sw, lt));
                // A thin wet glint just inside each edge (matte, painted).
                liq = mix(liq, vec3(0.47, 0.52, 0.34), (1.0 - smoothstep(0.0, max(lw * 1.2, 0.005), abs(lt - 0.512))) * 0.7);
                // Along and across the run (\`flowAngle\`; the strokes fade where runs meet).
                float ph = (here.a - 0.5) * 3.14159265;
                vec2 fd = cos(ph) * vec2(0.958, 0.287) + sin(ph) * vec2(-0.287, 0.958);
                vec2 fp = vec2(dot(p, fd), dot(p, vec2(-fd.y, fd.x)));
                float calm = (1.0 - smoothstep(0.3, 0.7, fwidth(here.a) / max(px, 1e-4))) * smoothstep(0.54, 0.6, l);
                vec2 sc = vec2(fp.x * 0.45 - uTime * 0.13, fp.y * 4.0);
                sc.x += 5.0 * hash21(vec2(floor(sc.y), 3.1));
                vec2 sid = floor(sc);
                vec2 sf = fract(sc);
                float stroke = smoothstep(0.0, 0.3, sf.x) * (1.0 - smoothstep(0.5, 0.95, sf.x));
                stroke *= 1.0 - smoothstep(0.1, 0.24, abs(sf.y - 0.5 + 0.12 * sin(sf.x * 6.28 + sid.x)));
                stroke *= step(0.55, hash21(sid + 0.7)) * calm * (1.0 - smoothstep(0.06, 0.12, px));
                // (Foam in steps of 8, the city's stonework in the low bits: \`sewerFoam\`.)
                float stw = mod(cell.b + 0.5, 8.0) - 0.5;
                // (Blended between squares, so froth has no square edge: four fetches, in the channel only.)
                float fo = 0.0;
                if (uPad > 0.5 && mat == 3 && l > 0.48) {
                    vec2 fq = q - 0.5;
                    ivec2 f0 = ivec2(floor(fq));
                    vec2 fw4 = fract(fq);
                    ivec2 fm = ivec2(uN) - 1;
                    vec4 fs = vec4(texelFetch(uCells, clamp(f0, ivec2(0), fm), 0).b, texelFetch(uCells, clamp(f0 + ivec2(1, 0), ivec2(0), fm), 0).b,
                                   texelFetch(uCells, clamp(f0 + ivec2(0, 1), ivec2(0), fm), 0).b, texelFetch(uCells, clamp(f0 + ivec2(1, 1), ivec2(0), fm), 0).b) * 255.0;
                    fs = max(fs - mod(fs + 0.5, 8.0) + 0.5, 0.0) / 248.0;
                    fo = mix(mix(fs.x, fs.y, fw4.x), mix(fs.z, fs.w, fw4.x), fw4.y);
                }
                // (No strokes in the froth, where the runs' ways meet and they'd break up.)
                stroke *= 1.0 - smoothstep(0.1, 0.4, fo);
                liq = mix(liq, liq * 1.25 + vec3(0.03, 0.04, 0.02), stroke * 0.7);
                // Scum and debris, drifting more slowly (cells 2 x 0.6 squares).
                vec2 bc = vec2(fp.x * 0.5 - uTime * 0.06, fp.y * 1.6);
                vec2 bid = floor(bc);
                float bh = hash21(bid + 2.3);
                vec2 bv = (fract(bc) - vec2(0.3 + 0.4 * hash21(bid + 5.1), 0.5)) * vec2(2.0, 0.625);
                float deb = step(0.94, bh);
                // (Two soft lobes, smooth-joined; debris a single sliver.)
                float ba = 6.2832 * hash21(bid + 3.7);
                vec2 bo = vec2(cos(ba), sin(ba));
                float br = mix(0.12 + 0.04 * hash21(bid + 8.7), 0.09, deb);
                vec2 be = bv * vec2(1.0, 1.0 + deb);
                float bd1 = length(be - bo * 0.05 * (1.0 - deb)) - br;
                float bd2 = length(be + bo * 0.09) - br * 0.68 + deb;
                float bk = clamp(0.5 + 0.5 * (bd2 - bd1) / 0.06, 0.0, 1.0);
                float bd = mix(bd2, bd1, bk) - 0.06 * bk * (1.0 - bk);
                float bew = max(px, 0.015);
                float blob = (1.0 - smoothstep(-bew, bew, bd)) * step(0.72, bh) * calm;
                vec2 bg = bv.x * fd + bv.y * vec2(-fd.y, fd.x);
                vec3 scum = mix(vec3(0.44, 0.45, 0.31), vec3(0.55, 0.55, 0.40), smoothstep(-0.3, 0.6, -dot(bg, uLight) / br));
                scum = mix(scum, vec3(0.30, 0.22, 0.14), deb);
                liq = mix(liq, scum, blob * 0.8);
                // Foam where runs meet, end or fall out (sewer sections' brick only): soft cream
                // patches merging along the falling water, fading out softly.
                // (Where runs meet the way turns within a texel, and \`fp\`, far from the origin, swings
                // through many noise cells a pixel: there the noise fades to its mean, or it speckles.)
                vec2 fc = vec2(fp.x * 2.2 - uTime * 0.3, fp.y * 2.8);
                vec2 fcw = fwidth(fc);
                float fsharp = 1.0 - smoothstep(0.25, 0.6, max(fcw.x, fcw.y));
                if (fo > 0.0) {
                    // (Value noise from hashes, drifting downstream, roughened by \`wob\`; no fetches.)
                    vec2 fi = floor(fc);
                    vec2 ff = fract(fc);
                    ff = ff * ff * (3.0 - 2.0 * ff);
                    float fn = mix(mix(hash21(fi), hash21(fi + vec2(1.0, 0.0)), ff.x), mix(hash21(fi + vec2(0.0, 1.0)), hash21(fi + 1.0), ff.x), ff.y);
                    fn = 0.75 * mix(0.5, fn, fsharp) + 0.25 * wob;
                    float fv = 1.2 * (fn - 0.5) + 1.1 * fo - 0.55;
                    float fw = 0.06 + 0.5 * px;
                    float fpat = smoothstep(-fw, fw, fv) * smoothstep(0.52, 0.56, l) * smoothstep(0.0, 0.2, fo);
                    vec3 cream = liq * 1.05 + vec3(0.16, 0.14, 0.10);
                    // (Lit from the upper left: lighter on the side toward the light.)
                    cream += vec3(0.03) * clamp(-dot(fd, uLight) * fv * 4.0, -1.0, 1.0);
                    liq = mix(liq, cream, fpat * 0.85);
                }
                // Kerb stones along the edge (sewer sections): a lighter dressed course in stones
                // a square or so long, the lip toward the water shaded, chipped here and there.
                if (uPad > 0.5 && mat == 3) {
                    float kw = max(lw, 0.004);
                    float kerb = smoothstep(0.26 - kw, 0.26 + kw, l) * (1.0 - inside);
                    float ku = fp.x * 0.85;
                    float kid = floor(ku);
                    float kf = fract(ku);
                    float kh = hash21(vec2(kid, 7.7));
                    float kwarm = step(3.5, stw);
                    vec3 kc = mix(vec3(0.63, 0.61, 0.57), vec3(0.72, 0.65, 0.53), kwarm) * (0.92 + 0.08 * floor(kh * 2.999));
                    // The lip: the stone's face dropping to the water.
                    kc *= mix(1.0, 0.8, smoothstep(0.47, 0.49, l));
                    // Chips: a bite or two out of the lip.
                    float cx = kf - 0.25 - 0.5 * hash21(vec2(kid, 2.9));
                    float chip = step(0.55, kh) * (1.0 - smoothstep(0.0, 0.03, length(vec2(cx * 1.4, (0.5 - l) * 2.5)) - 0.14 - 0.03 * sin(kf * 40.0)));
                    kc = mix(kc, col * 0.78, chip);
                    float kcalm = 1.0 - smoothstep(0.6, 1.2, fwidth(here.a) / max(px, 1e-4));
                    float kj = (1.0 - smoothstep(0.0, 0.04 + 1.2 * fwidth(ku), min(kf, 1.0 - kf))) * kcalm * (1.0 - smoothstep(0.12, 0.25, fwidth(ku)));
                    kc = mix(kc, kc * 0.66, kj * 0.8);
                    // (Its inner edge: a mid-tone joint on the walkway.)
                    kc = mix(kc, col * 0.7, (1.0 - smoothstep(0.0, kw * 2.5, l - 0.26)) * 0.7);
                    col = mix(col, kc, kerb);
                }
                // On the walkway: damp stone toward the water, a soft slime band at its edge, slime
                // at the wall foot, a few puddles.
                col *= mix(1.0, 0.86, smoothstep(0.06, 0.4, l));
                col = mix(col, vec3(0.36, 0.40, 0.22), smoothstep(0.44 + 0.04 * wob, 0.49, l) * 0.4);
                col = mix(col, vec3(0.31, 0.35, 0.21), (1.0 - smoothstep(0.05, 0.16 + 0.14 * wob, d)) * 0.5);
                vec2 pc = p * 0.5;
                vec2 pid = floor(pc);
                vec2 pv = (fract(pc) - 0.3 - 0.4 * vec2(hash21(pid + 7.7), hash21(pid + 2.9))) * 2.0;
                float pr = (0.26 + 0.12 * hash21(pid + 3.3)) * (1.0 + 0.15 * sin(pv.x * 9.0 + pv.y * 7.0));
                float pud = (1.0 - smoothstep(pr - max(px, 0.015), pr + max(px, 0.015), length(pv * vec2(1.0, 1.4)))) * step(0.8, hash21(pid + 0.4));
                pud *= (1.0 - smoothstep(0.12, 0.3, l)) * smoothstep(0.18, 0.35, d);
                vec3 wetCol = col * vec3(0.76, 0.80, 0.80) + vec3(0.03, 0.04, 0.04);
                wetCol = mix(wetCol, vec3(0.72, 0.78, 0.74), (1.0 - smoothstep(0.0, 0.08, length(pv + uLight * pr * 0.55) - pr * 0.3)) * 0.35);
                col = mix(col, wetCol, pud);
            } else {
                // Painted like the surface's lava (\`drawnLavaLook\`): a flat orange body, a pale glow rim
                // just inside an uneven shore, a few dark cooled plates with a hot seam, scorched rock outside.
                // (The wobble only near the shore: out in the rock and deep in the lava the field is flat.)
                float wob0 = 1.6 * (0.7 * vnoise(p * 0.9 + 17.0) + 0.3 * vnoise(p * 2.3 + 5.0) - 0.5);
                l = here.g + wob0 * smoothstep(0.04, 0.25, here.g) * (1.0 - smoothstep(0.6, 0.85, here.g));
                lw = max(fwidth(l), 1e-3);
                inside = smoothstep(0.5 - lw, 0.5 + lw, l);
                // Squares inside the shore (from the gradient, so the band is even; deep in, just "far"), and
                // the field's own signed depth (alpha: 0.5 + squares / 8).
                float sdep = (here.a - 0.5) * 8.0;
                // (From the depth field, shifted with the wobble; the shore's blur lies ~0.2 squares past the squares' edge.)
                float ein = sdep + 0.2 + (l - here.g) * 0.77;
                // Plates: one cell of 8 squares each, a lobed round 1.2 to 2.2 squares across its middle, kept
                // 1.5 squares clear of the shore (its middle's depth), so a narrow channel has none.
                vec2 pcl = floor(p / 8.0);
                vec2 pid8 = mod(pcl, 64.0);
                vec2 pv = p - (pcl + 0.3 + 0.4 * vec2(hash21(pid8 + 1.3), hash21(pid8 + 8.1))) * 8.0;
                float prMax = 1.2 + 1.0 * hash21(pid8 + 5.1);
                float pl = length(pv);
                float pr = min(prMax, (field(q - pv).a - 0.5) * 8.0 - 1.5);
                float pa = atan(pv.y, pv.x);
                float pph = 6.2832 * hash21(pid8 + 9.4);
                float pe = pr * (1.0 + 0.16 * sin(3.0 * pa + pph) + 0.08 * sin(5.0 * pa + 2.0 * pph)) - pl;
                float paa = max(px, 0.02);
                float pvalid = step(hash21(pid8 + 3.7), 0.65) * step(0.8, pr) * (1.0 - smoothstep(0.15, 0.4, px));
                float plate = smoothstep(-paa, paa, pe) * pvalid;
                float pseam = max(smoothstep(-0.2 - paa, -0.2 + paa, pe) * pvalid - plate, 0.0);
                liq = vec3(0.90, 0.36, 0.12);
                liq = mix(liq, vec3(1.0, 0.68, 0.26), 1.0 - smoothstep(0.42, 0.42 + max(px, 0.04), ein));
                liq = mix(liq, vec3(0.38, 0.18, 0.12), plate);
                liq = mix(liq, vec3(1.0, 0.76, 0.34), pseam * 0.9);
                // Scorched rock about a square wide outside the shore, softly edged, a faint warmth at the shore.
                float scorch = (1.0 - inside) * (1.0 - smoothstep(0.2, 1.7, -sdep));
                col = mix(col, col * vec3(0.42, 0.34, 0.3), scorch * 0.9);
                col += vec3(0.22, 0.07, 0.01) * smoothstep(0.3, 0.5, l) * (1.0 - inside);
            }
            col = mix(col, liq, inside);
            col = mix(col, INK, (1.0 - smoothstep(0.0, lw * 2.0, abs(l - 0.5))) * 0.55);
        }
        // The 5-ft grid.
        if (uGhost < 0.5 && uGrid > 0.0) {
            vec2 gq = min(fract(q), 1.0 - fract(q));
            float gw = length(fwidth(q));
            // (Light over what is nearly black: a chasm, deep water.)
            vec3 gc = mix(vec3(0.45, 0.43, 0.40), INK, smoothstep(0.05, 0.16, dot(col, vec3(0.3, 0.59, 0.11))));
            // Like the surface grid: 0.4-1.2 px soft line.
            float gpx = min(gq.x, gq.y) / max(gw, 1e-5);
            col = mix(col, gc, (1.0 - smoothstep(0.4, 1.2, gpx)) * uGridAlpha);
        }
        alpha = 1.0;
    }
    // The wall's inked outline.
    col = mix(col, INK, (1.0 - smoothstep(0.0, aa * 1.6, abs(d))) * 0.85);
    // A neighbouring section: its floors and their rims only, faint.
    if (uGhost > 0.5) alpha *= d < -rim ? 0.0 : 0.42;
    finalColor = vec4(col * alpha, alpha) * uColor;
}
`,ja=`#version 300 es
// A coaching inn's yard paving under its gallery and gate lane, in a building's interior view.
// MIRRORS ground.frag's street cobbles (surface 14, not the fan pattern): hash21 / vnoise / fbm3,
// stoneLook, the non-fan branch of cobbles(), the SURF[14] tint with uStone, and the 5-ft grid over
// paving. Keep it in step with ground.frag. The stones come from WORLD coordinates (the ground's
// own lattice, \`w\` = global square coordinates, noise period 512), so they run on unbroken from the
// open yard's real cobbles.
//
// vLocal: the interior's grid coordinates (squares of the building's frame).
// uOff: the world's square coordinates (mod 512) of the interior grid's origin; uAxis / uAcross:
//       the world step of one grid square along x and y (unit vectors, as \`Interior.axis\` / \`across\`).
// uPxPerSq: pixels a square, as the ground's. uStone: the town's stone tone, the ground's.
// uShade: the ground's own light on flat paving (0.6: as bright as the street's stones outside, no roofed shade added).
precision highp float;
in vec2 vUV;
in vec2 vLocal;

out vec4 finalColor;

uniform highp sampler2D uNoise;
uniform vec2 uOff;
uniform vec2 uAxis;
uniform vec2 uAcross;
uniform float uPxPerSq;
uniform vec3 uStone;
uniform float uShade;
uniform float uGrid;

const vec3 INK = vec3(0.12, 0.10, 0.08);
const vec3 COBBLE = vec3(0.66, 0.62, 0.55);

float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
}

float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return texture(uNoise, (i + f + 0.5) / 512.0).r;
}

float fbm3(vec2 p) {
    return 0.55 * vnoise(p) + 0.3 * vnoise(p * 2.13 + 7.1) + 0.15 * vnoise(p * 4.37 + 3.3);
}

vec3 stoneLook(vec3 col, vec2 v, float hs, float joint, float aa) {
    vec3 st = col * (0.955 + 0.045 * floor(hs * 2.999));
    float side = dot(v, vec2(-0.7071));
    float lit = smoothstep(0.42 - aa, 0.42 + aa, side);
    float shade = smoothstep(0.38 - aa, 0.38 + aa, -side);
    st *= 1.0 + (0.06 * lit - 0.12 * shade) * mix(0.75, 1.0, smoothstep(20.0, 25.0, uPxPerSq));
    joint *= mix(0.8, 1.0, smoothstep(20.0, 28.0, uPxPerSq));
    vec3 c = mix(st, col * 0.86, joint);
    float stroke = step(0.667, fract(hs * 13.7)) * smoothstep(0.2, 0.6, -side);
    return mix(c, INK, joint * stroke * 0.55);
}

// (Fade 1: the paving's own middle, never its edge.)
vec3 cobbles(vec3 col, vec2 w) {
    vec3 flat_ = col * 0.95;
    float px = 0.5714 * uPxPerSq;
    float show = smoothstep(5.0, 10.0, px);
    if (show <= 0.0) return flat_;
    float jw = max(0.5, 0.035 * px);
    vec2 p = w * 1.75;
    float rb = floor(p.y - 0.5);
    float s1 = -9.0;
    float s2 = -9.0;
    vec2 v1 = vec2(0.0);
    float h1 = 0.0;
    for (int k = 0; k < 4; k++) {
        float r = rb + float(k >> 1);
        float off = 0.5 * mod(r, 2.0);
        vec2 c = vec2(floor(p.x - off - 0.5) + float(k & 1), r);
        float h = hash21(mod(c, 896.0));
        float cx = c.x + 0.5 + off;
        float wy = 0.12 * sin(cx * (2.0862 / 1.75) + 6.2832 * hash21(vec2(mod(r, 896.0), 3.0)));
        vec2 o = p - vec2(cx, r + 0.5 + wy) - (vec2(h, fract(h * 37.1)) - 0.5) * vec2(0.24, 0.1);
        float ang = (fract(h * 41.0) - 0.5) * 0.7;
        vec2 ax = vec2(cos(ang), sin(ang));
        float isx = 1.0 / (1.0 + 0.15 * fract(h * 7.3));
        vec2 m = vec2(dot(o, ax) * isx, dot(o, vec2(-ax.y, ax.x)));
        float rad = 0.5 * (0.85 + 0.3 * fract(h * 3.1));
        float s = rad - length(m);
        if (s > s1) {
            s2 = s1;
            s1 = s;
            v1 = (ax * (m.x * isx) + vec2(-ax.y, ax.x) * m.y) / rad;
            h1 = h;
        } else {
            s2 = max(s2, s);
        }
    }
    float a2 = 0.5 * (s1 - s2);
    float hk = max(0.12 - abs(s1 - a2), 0.0) / 0.12;
    float gap = min(s1, a2) - hk * hk * 0.03;
    float joint = 1.0 - smoothstep(jw - 0.5, jw + 0.5, gap * px);
    vec3 stone = stoneLook(col, v1, fract(h1 * 19.7), joint, 2.5 / px);
    return mix(flat_, stone, show);
}

void main() {
    vec2 w = uOff + uAxis * vLocal.x + uAcross * vLocal.y;
    vec3 col = cobbles(COBBLE * (0.94 + 0.1 * fbm3(w * 0.45)) * uStone, w);
    col *= uShade;
    // 5-ft grid, as the ground draws it over cobbles (world-axis lattice).
    float show = smoothstep(5.0, 10.0, 0.5714 * uPxPerSq);
    vec2 f = fract(w);
    vec2 g = min(f, 1.0 - f) * uPxPerSq;
    float line = 1.0 - smoothstep(0.4, 1.2, min(g.x, g.y));
    col = mix(col, INK, line * mix(0.28, 0.45, show) * uGrid);
    finalColor = vec4(col, 1.0);
}
`,Ma=`sewer tunnel`,Na=.5;function Pa([e,t,n,r,i],a,o){let[s,c]=[n-e,r-t],l=Math.max(0,Math.min(1,((a-e)*s+(o-t)*c)/Math.max(s*s+c*c,1e-9))),[u,d]=[a-e-l*s,o-t-l*c],f=Math.max(Math.hypot(u,d),1e-9);return[f-i,u/f,d/f]}function Fa(e,t,n,r){if(!e.paths?.length)return null;let i=t=>t[0]>=0&&t[1]>=0&&t[0]<n&&t[1]<r?e.cells[t[1]*n+t[0]]:-1,[a,o]=fa(t),[s,c]=[i(a),i(o)];if(s<0||c<0)return null;let[l,u]=[e.rooms[s].kind===Ma,e.rooms[c].kind===Ma];return l===u?null:l?{room:c,at:o}:{room:s,at:a}}function Ia(e,t,n){let r=new Set;for(let i of e.doors){let a=Fa(e,i,t,n);a&&r.add(a.room)}return r}function La(e,t,n,r){let i=Fa(e,t,n,r);if(!i)return null;let a=[i.at[0]+.5,i.at[1]+.5],[o,s,c]=e.paths.reduce((e,t)=>{let n=Pa(t,a[0],a[1]);return!e||n[0]<e[0]?n:e},null),l=(e,t)=>[a[0]+s*(e-o)-c*t,a[1]+c*(e-o)+s*t],u=.45,d=.6;return{a:l(Na/2,-.45),b:l(Na/2,u),threshold:[l(-.04,u),l(-.04,-.45),l(d,-.45),l(d,u)]}}var Ra=e=>e!==void 0&&e>=3&&e<=6,za=e=>e!==void 0&&e>=1&&e<=7,Ba=1-Math.SQRT1_2,Va=e=>e>=3?.75:.5,Ha=(e,t)=>{let n=Math.min(e/2,t-1);return n<1?0:n},Ua=e=>Math.max(3,Math.min(16,Math.round(e*4)));function Wa(e,t){let[n,r,i,a]=e,[o,s]=[i-n,a-r];if(t===1){let e=Math.min(o,s)/2,t=[],c=Ua(e),l=[[i-e,r+e,-Math.PI/2],[i-e,a-e,0],[n+e,a-e,Math.PI/2],[n+e,r+e,Math.PI]];for(let[n,r,i]of l)for(let a=0;a<=c;a++)t.push([n+e*Math.cos(i+a/c*(Math.PI/2)),r+e*Math.sin(i+a/c*(Math.PI/2))]);return na(t)}if(t===2||t===7){let e=t===2?Ba*Math.min(o,s):Va(Math.min(o,s));return[[n+e,r],[i-e,r],[i,r+e],[i,a-e],[i-e,a],[n+e,a],[n,a-e],[n,r+e]]}if(Ra(t)){let e=t===3||t===5?o:s,c=t===3||t===5?s:o,l=Ha(e,c),u=[];if(l<=0)u.push([0,0],[e,0]);else{let t=2*Ua(Math.max(l,e/2));for(let n=0;n<=t;n++){let r=Math.PI+n/t*Math.PI;u.push([e/2+e/2*Math.cos(r),l+l*Math.sin(r)])}}return u.push([e,c],[0,c]),ta(na(u.map(([e,o])=>t===3?[n+e,r+o]:t===5?[n+e,a-o]:t===6?[n+o,r+e]:[i-o,r+e])))}return null}function Ga(e,t,n){let r=e.rooms.map(()=>null);for(let i=0;i<n;i++)for(let n=0;n<t;n++){let a=e.cells[i*t+n];if(a<0)continue;let o=r[a];r[a]=o?[Math.min(o[0],n),Math.min(o[1],i),Math.max(o[2],n+1),Math.max(o[3],i+1)]:[n,i,n+1,i+1]}return r}var Ka=J+.5,qa=e=>e.real?e.parts:e.disc?[e.disc.line]:null,Ja=[[-1,0],[0,-1],[1,0],[0,1]],Ya=new Set([`corridor`,`minstrels' gallery`,`mural passage`]),Xa=[...Ja,[-1,-1],[1,-1],[1,1],[-1,1]],Za=e=>e.flatMap(e=>e),Qa=(e,t)=>[[e,t],[e+1,t],[e+1,t+1],[e,t+1]];function $a(e,t){let n=new Uint8Array(t);for(let r of e)for(let e=0;e<t;e++)r.cells[e]>=0&&(n[e]=1);return n}function eo(e,t,n,r){let i=e.rooms[n].shape;return Wa(r,i)}function to(e){let t=e.flat().slice().sort((e,t)=>e[0]-t[0]||e[1]-t[1]);if(t.length<3)return null;let n=(e,t,n)=>(t[0]-e[0])*(n[1]-e[1])-(t[1]-e[1])*(n[0]-e[0]),r=e=>{let t=[];for(let r of e){for(;t.length>=2&&n(t[t.length-2],t[t.length-1],r)<=1e-9;)t.pop();t.push(r)}return t.pop(),t},i=ta([...r(t),...r(t.slice().reverse())]);if(i.length<3)return null;let a=i.map(e=>e[0]),o=i.map(e=>e[1]);for(let t=Math.min(...o);t<=Math.max(...o);t+=.1)for(let n=Math.min(...a);n<=Math.max(...a);n+=.1)if(q([n,t],i)>.02&&!e.some(e=>q([n,t],e)>=-.02))return null;return i}function no(e,t,n,r,i,a){let o=!!e?.length;if(!t.rooms.some(e=>za(e.shape))&&!o)return null;let s=o?e.map(e=>e.map(e=>[e[0],e[1]])):[[[0,0],[n,0],[n,r],[0,r]]],c=n+2,l=(e,t)=>(t+1)*c+e+1,u=(e,i)=>e>=0&&i>=0&&e<n&&i<r?t.cells[i*n+e]:-1,d=Ga(t,n,r),f=o?s.map(e=>Oa(e,s,-J)):s,p=(e,i)=>{for(let a=0;a<r;a++)for(let r=0;r<n;r++){let o=q([r+.5,a+.5],e);if(t.cells[a*n+r]===i?o<=0:o>.03)return!1}return!0},m=t.rooms.map((e,r)=>{let i=d[r],a=i&&za(e.shape)?eo(t,n,r,i):null;if(!a)return null;if(o&&e.shape===1&&s.length===1&&ka(s[0])&&f[0].length&&p(f[0],r))return f[0];let c=f.map(e=>ra(a,e)).filter(e=>e.length).sort((e,t)=>Math.abs(ea(t))-Math.abs(ea(e)));if(c.length>1){let e=to(f.filter(e=>ra(a,e).length)),t=e?ra(a,e):[];if(t.length)return t}return c[0]??null});t.rooms.forEach((e,n)=>{let r=d[n];if(e.kind!==`open to below`||e.shape!==1||!r||!m[n])return;let i=new Map;for(let e=r[1];e<r[3];e++)for(let t=r[0];t<r[2];t++)if(u(t,e)===n)for(let[r,a]of Ja){let o=u(t+r,e+a);o>=0&&o!==n&&i.set(o,(i.get(o)??0)+1)}let a=[...i].sort((e,t)=>t[1]-e[1]||e[0]-t[0])[0]?.[0];if(a===void 0||!Ya.has(t.rooms[a].kind)||m[a])return;let o=Wa([r[0]-1,r[1]-1,r[2]+1,r[3]+1],1),s=o?f.map(e=>ra(o,e)).filter(e=>e.length).sort((e,t)=>Math.abs(ea(t))-Math.abs(ea(e)))[0]:void 0;s&&(m[a]=s)});let h=e=>e>=0&&!!m[e]?.length,g=new Int32Array(c*(r+2)).fill(-1);for(let e=-1;e<=r;e++)for(let t=-1;t<=n;t++){let a=u(t,e);if(a>=0){g[l(t,e)]=a;continue}let c=t>=0&&e>=0&&t<n&&e<r;if(!o){c&&i[e*n+t]&&(g[l(t,e)]=-2);continue}if(!ma(Qa(t,e),s).length)continue;let d=-2;if(!(c&&i[e*n+t])&&pa([t+.5,e+.5],s)<=Ka)for(let[n,r]of Xa){let i=u(t+n,e+r);if(i>=0){d=h(i)?-2:i;break}}g[l(t,e)]=d}let _=new Int32Array(n*r).fill(-1),v=new Map;for(let e of t.doors){if(e.kind===`secret`)continue;let[t,r]=fa(e),[i,a]=[u(t[0],t[1]),u(r[0],r[1])];i<0||a<0||i===a||(h(i)&&!h(a)&&v.set(t[1]*n+t[0],a),h(a)&&!h(i)&&v.set(r[1]*n+r[0],i))}for(let e=0;e<r;e++)for(let t=0;t<n;t++){let r=u(t,e);if(!h(r))continue;let i=v.get(e*n+t)??-2;for(let[n,a]of Ja){let o=u(t+n,e+a);if(i!==-2)break;o>=0&&o!==r&&!h(o)&&(i=o)}_[e*n+t]=i}let y=a&&u(a[0],a[1]),b=m.map((e,t)=>a&&e?.length&&t!==y?Ta(e,a):null);return{nx:n,ny:r,parts:s,real:o,owner:g,under:_,polys:m,...a&&b.some(e=>e)?{stair:{box:a,round:b}}:{}}}function ro(e,t,n){let r=!1;for(let{seg:n,clip:i}of t){let[t,a]=n;for(let n of ha(t,a,i))e.moveTo(t[0]+(a[0]-t[0])*n[0],t[1]+(a[1]-t[1])*n[0]).lineTo(t[0]+(a[0]-t[0])*n[1],t[1]+(a[1]-t[1])*n[1]),r=!0}r&&e.stroke(n)}var io=(e,t,n)=>t>=0&&n>=0&&t<e.nx&&n<e.ny&&e.under[n*e.nx+t]!==-1?e.under[n*e.nx+t]:e.owner[(n+1)*(e.nx+2)+t+1];function ao(e,t,n,r,i,a){let{nx:o,ny:s,parts:c,polys:l}=t,u=[];for(let n=-1;n<=s;n++)for(let a=-1;a<=o;a++){let o=io(t,a,n);if(!(o<0||r(o)<0)){for(let t of ma(Qa(a,n),c))e.poly(Za(t)).fill(r(o));for(let e of i(a,n,r(o)))u.push({seg:e,clip:c})}}ro(e,u,{width:.03,color:0,alpha:.25});let d=[];l.forEach((t,n)=>{if(!t?.length||r(n)<0)return;e.poly(Za(t)).fill(r(n));let a=t.map(e=>e[0]),o=t.map(e=>e[1]);for(let e=Math.floor(Math.min(...o));e<Math.ceil(Math.max(...o));e++)for(let o=Math.floor(Math.min(...a));o<Math.ceil(Math.max(...a));o++)for(let a of i(o,e,r(n)))d.push({seg:a,clip:[t]})}),ro(e,d,{width:.03,color:0,alpha:.25}),a?.();let f=[];for(let e=0;e<s;e++)for(let t=0;t<o;t++){let i=n.cells[e*o+t];if(i<0||r(i)<0)continue;let a=l[i]?.length?[l[i]]:c,s=Qa(t,e);for(let e=0;e<4;e++)f.push({seg:[s[e],s[(e+1)%4]],clip:a})}ro(e,f,{width:.04,color:0,alpha:.35})}var oo=.045;function so(e,t,n,r){if(!t.length)return;if(n===`tone`){for(let n of t)e.poly(Za(n),!0);e.fill(r);return}let i=e=>`${Math.round(e[0]*1e4)},${Math.round(e[1]*1e4)}`,a=new Map;for(let e of t)for(let t=0;t<e.length;t++){let[n,r]=[e[t],e[(t+1)%e.length]],[o,s]=[i(n),i(r)];if(o===s)continue;let c=o<s?`${o};${s}`:`${s};${o}`;a.set(c,a.has(c)?null:[n,r])}let o=new Map;for(let e of a.values())if(e)for(let[t,n]of[e,[e[1],e[0]]]){let e=i(t),r=o.get(e);r?r.push([t,n]):o.set(e,[[t,n]])}let s=new Set,c=e=>{for(let t of o.get(e)??[]){let n=(o.get(i(t[1]))??[]).find(t=>i(t[1])===e&&!s.has(t));if(!s.has(t)&&n)return s.add(t).add(n),t}return null},l=!1;for(let t of o.keys())for(let n=c(t);n;n=c(t)){let t=[n[0],n[1]];for(let e=c(i(n[1]));e;e=c(i(e[1])))t.push(e[1]);if(t.length>3&&i(t[0])===i(t[t.length-1]))e.poly(Za(t.slice(0,-1)),!0);else{e.moveTo(t[0][0],t[0][1]);for(let n=1;n<t.length;n++)e.lineTo(t[n][0],t[n][1])}l=!0}l&&e.stroke({width:oo*2,color:r,cap:`square`,join:`miter`})}var co=.58,lo=48;function uo(e){let t=e.map(e=>e[0]),n=e.map(e=>e[1]),[r,i,a,o]=[Math.min(...t),Math.max(...t),Math.min(...n),Math.max(...n)],s=[(r+i)/2,(a+o)/2],c=(i-r+o-a)/4,l=c+co;return{c:s,r0:c,r:l,line:fo(s,l-J)}}var fo=(e,t)=>Array.from({length:lo},(n,r)=>[e[0]+Math.cos(r/lo*Math.PI*2)*t,e[1]+Math.sin(r/lo*Math.PI*2)*t]);function po(e,t){let{nx:n,ny:r}=e,i=[];for(let a=0;a<r;a++)for(let r=0;r<n;r++)Math.hypot(r+.5-t.c[0],a+.5-t.c[1])<t.r+1&&io(e,r,a)>=0&&i.push(Qa(r,a));let[a,o]=[fo(t.c,t.r0*.995),fo(t.c,t.r)];return a.flatMap((e,t)=>{let n=(t+1)%lo;return i.reduce((e,t)=>e.flatMap(e=>wa(e,t)),[ta([e,a[n],o[n],o[t]])])})}function mo(e){if(e.disc)return po(e,e.disc);let{nx:t,ny:n,parts:r,polys:i}=e,a=i.filter(e=>!!e?.length).map(e=>({p:e,box:[Math.min(...e.map(e=>e[0])),Math.min(...e.map(e=>e[1])),Math.max(...e.map(e=>e[0])),Math.max(...e.map(e=>e[1]))]})),o=[];for(let i=-1;i<=n;i++)for(let n=-1;n<=t;n++){if(io(e,n,i)!==-2)continue;let t=ma(Qa(n,i),r);for(let{p:e,box:r}of a)r[0]<n+1&&r[2]>n&&r[1]<i+1&&r[3]>i&&(t=t.flatMap(t=>wa(t,e)));o.push(...t)}return o}function ho(e,t,n){let{nx:r,ny:i}=e,a=qa(e),o=e=>e[0]>=0&&e[1]>=0&&e[0]<r&&e[1]<i?t.cells[e[1]*r+e[0]]:-1,[s,c]=fa(n),[l,u]=[o(s),o(c)],d=[(n.a[0]+n.b[0])/2,(n.a[1]+n.b[1])/2],f=[c[0]-s[0],c[1]-s[1]],p=Math.hypot(n.b[0]-n.a[0],n.b[1]-n.a[1])*.45,m={rooms:n.rooms,out:l<0||u<0,a:n.a,b:n.b,moved:!1},h=(e,t)=>({a:[e[0]-t[0]*p,e[1]-t[1]*p],b:[e[0]+t[0]*p,e[1]+t[1]*p]});if(m.out){let t=l>=0?l:u,n=l>=0?f:[-f[0],-f[1]],r=[Math.abs(n[1]),Math.abs(n[0])],i=a?va(d,n,a):{at:d,t:0,tangent:r};if(!i)return m;let o=i.tangent,s=i.at,c=ba(o,n),g=e.polys[t]?.length?xa(e.polys[t],s,c,d,n):null;if(g!==null&&(a||g>.245)){let e=[s[0]-c[0]*g,s[1]-c[1]*g],n=[s[0]+c[0]*J,s[1]+c[1]*J],r=h(e,o),i=h(n,o);if(a){let e=Oa(ya(s,a),a,J);[i.a,i.b]=[Sa(r.a,i.a,e),Sa(r.b,i.b,e)]}return{...m,...r,moved:!0,outer:s,inner:e,threshold:[r.a,r.b,i.b,i.a],room:t}}return Math.hypot(s[0]-d[0],s[1]-d[1])<1e-6?{...m,outer:s}:{...m,...h(Ca(s,o,p,.06,e.parts),o),moved:!0,outer:s}}if(e.stair){let{box:t,round:n}=e.stair,[r,i]=[s,c].map(([e,n])=>e>=t[0]&&e<t[2]&&n>=t[1]&&n<t[3]),a=n[l]?l:u,o=i?[-f[0],-f[1]]:f;if(r!==i&&n[a]){let t=q(d,e.polys[a])>0?d:sa(d,o,e.polys[a])?.at;if(t)return{...m,...h(t,[o[1],-o[0]]),moved:!0,inner:t}}}let g=go(e.polys,t,n,r,i);return g?{...m,...g,moved:!0,inner:[(g.a[0]+g.b[0])/2,(g.a[1]+g.b[1])/2]}:m}function go(e,t,n,r,i){let a=e=>e[0]>=0&&e[1]>=0&&e[0]<r&&e[1]<i?t.cells[e[1]*r+e[0]]:-1,[o,s]=fa(n),[c,l]=[a(o),a(s)];if(c<0||l<0)return null;let u=[(n.a[0]+n.b[0])/2,(n.a[1]+n.b[1])/2],d=[s[0]-o[0],s[1]-o[1]],f=Math.hypot(n.b[0]-n.a[0],n.b[1]-n.a[1])*.45;for(let[t,n]of[[l,d],[c,[-d[0],-d[1]]]]){let r=e[t],i=r?.length?sa(u,n,r):null;if(i)return{a:[i.at[0]-i.tangent[0]*f,i.at[1]-i.tangent[1]*f],b:[i.at[0]+i.tangent[0]*f,i.at[1]+i.tangent[1]*f]}}return null}function _o(e,t){let{nx:n,ny:r}=e,i=qa(e),a=e=>e[0]>=0&&e[1]>=0&&e[0]<n&&e[1]<r?t.cells[e[1]*n+e[0]]:-1,o=[];for(let[n,r,s,c]of t.windows){let[t,l]=fa({a:[n,r],b:[s,c]}),[u,d]=a(t)>=0?[a(t),[l[0]-t[0],l[1]-t[1]]]:[a(l),[t[0]-l[0],t[1]-l[1]]];if(u<0)continue;let f=[(n+s)/2,(r+c)/2],p=i?va(f,d,i):{at:f,t:0,tangent:[Math.abs(d[1]),Math.abs(d[0])]};if(!p)continue;let m=p.at,h=p.tangent,g=ba(h,d),_=e.polys[u],v=Math.max(J,(_?.length?xa(_,m,g,f,d):null)??.225);if(e.disc){o.push({at:m,tangent:h,room:u});continue}if(v+.225<.5){o.push({at:Ca(m,h,.3,.09,e.parts),tangent:h,room:u});continue}let y=[m[0]-g[0]*v,m[1]-g[1]*v],b=[m[0]-g[0]*J,m[1]-g[1]*J],x=[[y[0]-h[0]*.32,y[1]-h[1]*.32],[y[0]+h[0]*.32,y[1]+h[1]*.32],[b[0]+h[0]*.16,b[1]+h[1]*.16],[b[0]-h[0]*.16,b[1]-h[1]*.16]];o.push({at:m,tangent:h,room:u,inner:y,splay:x})}return o}function vo(e,t){if(t<=0)return e;let n=0;for(let t=1;t<e.length;t++)n+=Math.hypot(e[t][0]-e[t-1][0],e[t][1]-e[t-1][1]);if(n<=t*2)return null;let r=e.slice();for(let e=0;e<2;e++){let e=t;for(;;){let[t,n]=r,i=Math.hypot(n[0]-t[0],n[1]-t[1]);if(i>e){r[0]=[t[0]+(n[0]-t[0])*e/i,t[1]+(n[1]-t[1])*e/i];break}e-=i,r.shift()}r=r.reverse()}return r}function yo(e,t,n,r){let i=0;for(let n of t.rings)e.poly(Za(n),!0),i++;for(let r of t.runs){let t=vo(r,n);if(t){e.moveTo(t[0][0],t[0][1]);for(let n=1;n<t.length;n++)e.lineTo(t[n][0],t[n][1]);i++}}i&&e.stroke(r)}function bo(e,t,n,r){let{nx:i,ny:a,owner:o,polys:s,parts:c}=e,l=i+2,u=(e,t)=>o[(t+1)*l+e+1],d=(e,n)=>e>=0&&n>=0&&e<i&&n<a&&t.cells[n*i+e]>=0&&!!s[t.cells[n*i+e]]?.length,f=new Set(t.doors.map(e=>`${Math.min(e.a[0],e.b[0])},${Math.min(e.a[1],e.b[1])},${e.a[0]===e.b[0]?`v`:`h`}`));for(let e of t.walls){if(!e.rail)continue;let t=e.a[0]===e.b[0],[n,r]=t?[Math.min(e.a[1],e.b[1]),Math.max(e.a[1],e.b[1])]:[Math.min(e.a[0],e.b[0]),Math.max(e.a[0],e.b[0])];for(let i=n;i<r;i++)f.add(t?`${e.a[0]},${i},v`:`${i},${e.a[1]},h`)}let p=s.filter(e=>!!e?.length),m=e=>e>=0&&t.rooms[e]?.kind===`roof`,h=[];for(let e of[!1,!0]){let t=e?a:i;for(let n=0;n<=(e?i:a);n++){let r=null;for(let i=-1;i<=t+1;i++){let[a,o]=e?[[n-1,i],[n,i]]:[[i,n-1],[i,n]],s=e?`${n},${i},v`:`${i},${n},h`;i<=t&&(()=>{let[e,t]=[u(a[0],a[1]),u(o[0],o[1])];return e>=0&&t>=0&&e!==t&&!m(e)&&!m(t)&&!d(a[0],a[1])&&!d(o[0],o[1])&&!f.has(s)})()?r??=i:r!==null&&(h.push(e?[[n,r],[n,i]]:[[r,n],[i,n]]),r=null)}}}let g={rings:[],runs:[]},_={rings:[],runs:[]};if(e.disc){let n=fo(e.disc.c,e.disc.r0+.12),r=e=>e[0]>=0&&e[1]>=0&&e[0]<i&&e[1]<a?t.cells[e[1]*i+e[0]]:-1;for(let e of t.walls){if(!e.exterior)continue;let t=Math.abs(e.b[0]-e.a[0])+Math.abs(e.b[1]-e.a[1]),[i,a]=[(e.b[0]-e.a[0])/t,(e.b[1]-e.a[1])/t],o=null;for(let c=0;c<=t;c++){let l=[e.a[0]+i*c,e.a[1]+a*c];c<t&&!fa({a:l,b:[l[0]+i,l[1]+a]}).some(e=>s[r(e)]?.length)?o??=l:o&&=(_.runs.push(...aa(o,l,[n])),null)}}}for(let[e,t]of h){let n=n=>[e[0]+(t[0]-e[0])*n,e[1]+(t[1]-e[1])*n];for(let r of ha(e,t,c))for(let[e,t]of aa(n(r[0]),n(r[1]),p))g.runs.push([e,t])}let v=(e,t)=>t.some(t=>Math.hypot(t[0]-e[0],t[1]-e[1])<.45),y=e=>[(e.a[0]+e.b[0])/2,(e.a[1]+e.b[1])/2],b={rings:[],runs:[]};s.forEach((i,a)=>{if(!i?.length||t.rooms[a].kind===`open to below`)return;let o=[...n.filter(e=>(e.rooms[0]===a||e.rooms[1]===a)&&e.inner).map(e=>({at:e.inner,half:Math.hypot(e.b[0]-e.a[0],e.b[1]-e.a[1])/2})),...r.filter(e=>e.room===a&&e.inner).map(e=>({at:e.inner,half:.32}))],s=e=>o.some(t=>Math.hypot(t.at[0]-e[0],t.at[1]-e[1])<t.half),l=e.stair?.round[a]??i,u=ua(l),d=t=>!s(y(u[t]))&&(e.real||pa(y(u[t]),c)>.02);u.every((e,t)=>d(t))?b.rings.push(l):b.runs.push(...da(u,d))});let x={rings:[],runs:[]},S=[],C=(e,t,n,r,i=0)=>{yo(e,g,0,{width:t,color:r,cap:`square`}),n>0&&yo(e,_,0,{width:n,color:r,cap:`square`}),yo(e,b,i,{width:t,color:r,cap:`butt`,join:`miter`}),n>0&&yo(e,x,i,{width:n,color:r,cap:`butt`,join:`miter`})};if(!e.real)return{kept:S,paint:C};let w=n.filter(e=>e.out&&e.outer).map(e=>e.outer),T=t.walls.filter(e=>e.arcade),E=e=>T.some(t=>{let[n,r]=[t.b[0]-t.a[0],t.b[1]-t.a[1]],i=n*n+r*r||1,a=((e[0]-t.a[0])*n+(e[1]-t.a[1])*r)/i;return a>0&&a<1&&Math.abs((e[0]-t.a[0])*r-(e[1]-t.a[1])*n)/Math.sqrt(i)<.6});return c.forEach((e,t)=>{let n=ua(e),r=e=>!v(y(n[e]),w)&&!E(y(n[e]))&&!c.some((r,i)=>i!==t&&q(y(n[e]),r)>1e-4);n.every((e,t)=>r(t))?x.rings.push(e):x.runs.push(...da(n,r)),S.push(...n.filter((e,t)=>r(t)))}),{kept:S,paint:C}}function xo(e,t,n){let r=Math.hypot(t[0]-e[0],t[1]-e[1]),[i,a]=[Math.atan2(t[1]-e[1],t[0]-e[0]),Math.atan2(n[1]-e[1],n[0]-e[0])],o=Math.atan2(Math.sin(a-i),Math.cos(a-i)),s=Math.max(2,Math.ceil(Math.abs(o)/.06));return Array.from({length:s+1},(t,n)=>[e[0]+Math.cos(i+o*n/s)*r,e[1]+Math.sin(i+o*n/s)*r])}function So(e,t,n,r,i){if(!t.length)return;let{c:a,r0:o,r:s}=n;for(let[n,c]of[[.055,r],[0,i]]){for(let{at:r}of t){let t=Math.hypot(r[0]-a[0],r[1]-a[1]),[i,c]=[(r[0]-a[0])/t,(r[1]-a[1])/t],l=(e,t)=>[a[0]+i*e-c*t,a[1]+c*e+i*t],[u,d]=[o-.09,s];e.poly(Za([l(u,-.13-n),l(u,.13+n),l(d,.045+n),l(d,-.045-n)]))}e.fill(c)}}function Co(e,t,n,r,i){e.poly(Za(i?[...xo(i,t[0],t[1]),...xo(i,t[2],t[3])]:t)).fill(n),e.moveTo(t[1][0],t[1][1]).lineTo(t[2][0],t[2][1]).moveTo(t[3][0],t[3][1]).lineTo(t[0][0],t[0][1]).stroke({width:oo*1.5,color:r,cap:`butt`})}function wo(e,t,n){let r=new Uint8Array(t*n),i=[],a=e.rooms.map(()=>null);if(!e.rooms.some(e=>e.shape))return{index:r,shapes:i,caverns:!1,polys:a};let o=Ga(e,t,n),s=new Map;e.rooms.forEach((n,r)=>{let c=o[r];c&&za(n.shape)&&i.length<253?(s.set(r,i.length+1),i.push({box:c,shape:n.shape,room:r}),a[r]=eo(e,t,r,c)):c&&n.shape===255&&s.set(r,255)});let c=!1;for(let i=0;i<t*n;i++){let t=e.cells[i],n=t>=0?s.get(t):void 0;n!==void 0&&(r[i]=n,c||=n===255)}for(let i of e.doors)if(i.kind!==`secret`)for(let[e,a]of fa(i))e>=0&&a>=0&&e<t&&a<n&&r[a*t+e]!==255&&(r[a*t+e]=0);let l=new Uint8Array(t*n);for(let e=0;e<t*n;e++){if(r[e]===0)continue;let[i,a]=[e%t,Math.floor(e/t)];for(let e=Math.max(0,a-1);e<=Math.min(n-1,a+1);e++)for(let n=Math.max(0,i-1);n<=Math.min(t-1,i+1);n++)l[e*t+n]=1}for(let e=0;e<t*n;e++)l[e]&&r[e]===0&&(r[e]=254);return{index:r,shapes:i,caverns:c,polys:a}}var To=e=>e===0||e===254,Eo=new WeakMap;function Do(e,t){let n=Eo.get(e);n||Eo.set(e,n=new Map);let r=n.get(t);if(r)return r;let i=e.levels[t];if(/^[uwky]:/.test(e.id)){let{polys:t}=wo(i,e.nx,e.ny),n=t.some(e=>e),a=i.doors.map(r=>La(i,r,e.nx,e.ny)??(n&&r.kind===`secret`?go(t,i,r,e.nx,e.ny):null));r={plan:null,doors:a.some(e=>e)?i.doors.map((e,t)=>{let n=a[t];return n?{a:n.a,b:n.b,rooms:e.rooms,out:!1,moved:!0,inner:[(n.a[0]+n.b[0])/2,(n.a[1]+n.b[1])/2],threshold:n.threshold}:{a:e.a,b:e.b,rooms:e.rooms,out:!1,moved:!1}}):null}}else{let n=e.outlines;if(e.outlines&&e.outlines.length>1){let t=e.outlines.map(e=>e.map(e=>[e[0],e[1]])),r=new Set;for(let n=0;n<e.nx*e.ny;n++){if(i.cells[n]<0)continue;let a=[n%e.nx+.5,Math.floor(n/e.nx)+.5],o=t.flatMap((e,t)=>q(a,e)>0?[t]:[]);o.length===1&&r.add(o[0])}n=e.outlines.filter((e,t)=>r.has(t))}let[a,o,s,c]=e.stairs,l=no(n,i,e.nx,e.ny,$a(e.levels,e.nx*e.ny),i.has_stairs?[a,o,a+s,o+c]:void 0),u=l&&!l.real&&e.id.startsWith(`t:`)?l.polys[0]:null;if(l&&u&&i.rooms[0]?.shape===1&&u.length>=8){l.disc=uo(u);for(let e=0;e<l.owner.length;e++)l.owner[e]===-2&&(l.owner[e]=-1)}let d=l?i.doors.map(e=>ho(l,i,e)):null,f=ko(e,t);d?.forEach((e,t)=>{if(!f||i.doors[t].kind!==`front`)return;let n=[(e.a[0]+e.b[0])/2,(e.a[1]+e.b[1])/2],[r,a]=f.south,o=Math.hypot(n[0]-f.c[0],n[1]-f.c[1])||1;if(((n[0]-f.c[0])*r+(n[1]-f.c[1])*a)/o<.6)return;let s=[f.c[0]+r*f.r,f.c[1]+a*f.r],[c,l]=[s[0]-n[0],s[1]-n[1]],u=Math.hypot(e.b[0]-e.a[0],e.b[1]-e.a[1])/2,p=(e.b[0]-e.a[0])*-a+(e.b[1]-e.a[1])*r>=0?[-a,r]:[a,-r],m=e=>[e[0]+c,e[1]+l];d[t]={...e,a:[s[0]-p[0]*u,s[1]-p[1]*u],b:[s[0]+p[0]*u,s[1]+p[1]*u],outer:e.outer&&m(e.outer),inner:e.inner&&m(e.inner),threshold:e.threshold?.map(m),moved:!0}}),r={plan:l,doors:d}}return n.set(t,r),r}var Oo=new Set([`yurt`,`felt hall`,`felt sanctuary`,`felt common room`]);function ko(e,t){let n=e.levels[t],r=e.outlines;if(!n||!r||r.length!==1||r[0].length<8||!n.rooms.some(e=>Oo.has(e.kind)))return null;let i=r[0].length,a=[r[0].reduce((e,t)=>e+t[0],0)/i,r[0].reduce((e,t)=>e+t[1],0)/i],o=r[0].reduce((e,t)=>e+Math.hypot(t[0]-a[0],t[1]-a[1]),0)/i,s=Math.hypot(e.axis[1],e.across[1])||1;return{c:a,r:o,south:[e.axis[1]/s,e.across[1]/s]}}var Ao=(e,t)=>Do(e,t).plan,jo=(e,t)=>Do(e,t).doors;function Mo(e,t,n){let r=Ia(e,t,n),i=n=>{if(!r.size)return[n];let i=Math.round(Math.abs(n.b[0]-n.a[0])+Math.abs(n.b[1]-n.a[1])),[a,o]=[Math.sign(n.b[0]-n.a[0]),Math.sign(n.b[1]-n.a[1])],s=[],c=0;for(let l=0;l<=i;l++){let u=[n.a[0]+a*l,n.a[1]+o*l],[d,f]=fa({a:u,b:[u[0]+a,u[1]+o]}),[p,m]=[e.cells[d[1]*t+d[0]],e.cells[f[1]*t+f[0]]],h=l<i&&(r.has(p)&&e.rooms[m]?.kind===`sewer tunnel`||r.has(m)&&e.rooms[p]?.kind===`sewer tunnel`);l<i&&!h||(l>c&&s.push({a:[n.a[0]+a*c,n.a[1]+o*c],b:u}),c=l+1)}return s},a=e.walls.filter(e=>!e.exterior).flatMap(e=>i(e));if(!e.rooms.some(e=>za(e.shape)))return a.map(e=>[e.a,e.b]);let{index:o,polys:s}=wo(e,t,n),c=(r,i)=>r>=0&&i>=0&&r<t&&i<n&&!To(o[i*t+r])&&o[i*t+r]!==255?s[e.cells[i*t+r]]:null,l=[];for(let e of a){let t=e.a[0]===e.b[0],[n,r]=t?[Math.min(e.a[1],e.b[1]),Math.max(e.a[1],e.b[1])]:[Math.min(e.a[0],e.b[0]),Math.max(e.a[0],e.b[0])];for(let i=n;i<r;i++){let[n,r]=t?[[e.a[0],i],[e.a[0],i+1]]:[[i,e.a[1]],[i+1,e.a[1]]],[a,o]=t?[c(e.a[0]-1,i),c(e.a[0],i)]:[c(i,e.a[1]-1),c(i,e.a[1])];if(!a||!o){l.push([n,r]);continue}for(let[e,t]of ha(n,r,[a,o]))l.push([[n[0]+(r[0]-n[0])*e,n[1]+(r[1]-n[1])*e],[n[0]+(r[0]-n[0])*t,n[1]+(r[1]-n[1])*t]])}}return l}var No=new Set([`tunnel`,`cobweb`,`shelf_fungus`,`ore_vein`,`niche`,`chains`,`sconce`,`banner`,`pipe`,`ladder`]),Po=new Set([`dais`,`collapsed_wall`,`throne`,`steps`,`climb_ladder`,`arcane_workbench`]),Fo=new Set([`throne`]),Io=new Set([`sewage`,`lava`,`rail`,`guano`,`moss`,`mycelium`,`rubble`,`debris`,`sulfur`,`drain`,`grille`]),Lo=new Set([`drain`,`grille`]),Ro=[[0,-1],[1,0],[0,1],[-1,0]],zo=e=>e.back!==void 0&&e.back>=0&&e.back<4?Ro[e.back]:null,Bo=([e,t])=>!e&&!t?null:Math.abs(t)>=Math.abs(e)?t<0?0:2:e>0?1:3,Vo={chest:`chest`,barrel:`barrel`,crate:`crate`,table:`table`,rug:`rug`,altar:`altar`,statue:`statue`,pillar:`pillar`,cage:`cage`,rack:`rack`,weapon_rack:`weapon_rack`,cot:`cot`,sarcophagus:`sarcophagus`,winch:`winch`,trapdoor:`trapdoor`,bookshelf:`bookcase`,desk:`desk`,long_table:`long_table`,vat:`vat`,anvil:`anvil`,forge:`forge`,hearth:`hearth`,keg_rack:`keg_rack`,chair_of_office:`chair_of_office`};function Ho(e,t){return t?Vo[e]:fe.has(e)||!ge.has(e)||Fo.has(e)?e:void 0}var Uo=new Set([`boulder`,`guano`,`moss`,`rubble`,`debris`,`sulfur`,`ore_vein`,`nest`,`rat_nest`]),Wo=[10130827,14172463,15239466,15256618,4173394,3114712,10114772,15789280],Go=e=>{if(e>=0&&e<Wo.length)return Wo[e];if(e>31)return Wo[0];let t=e-Wo.length;return Ko((t*47+20)%360/360,.62,[.5,.36,.64][t%3])};function Ko(e,t,n){let r=t*Math.min(n,1-n),i=t=>{let i=(t+e*12)%12;return Math.round(255*(n-r*Math.max(-1,Math.min(i-3,9-i,1))))};return i(0)<<16|i(8)<<8|i(4)}var qo=new Set([`water_shallow`,`water_deep`,`chasm`,`rubble_slope`]),Jo=new Set([`rope_bridge`,`stone_bridge`,`stepping_stone`]),Y=(e,t,n)=>{let r=Math.sin(e*127.1+t*311.7+n*74.7)*43758.5453;return r-Math.floor(r)};function Yo(e,t){let n=n=>{let r=e>>n&255;return Math.round(t<1?r*t:r+(255-r)*(t-1))&255};return n(16)<<16|n(8)<<8|n(0)}var Xo=[3422270,7107452,11186875];function Zo(e,t,n,r,i){let[a,o,s]=[.36,.27,.105],c=n-.06,l=i?.1:0,u=c-.06-l,d=(n,r)=>{e.moveTo(t+s,c+.02).lineTo(t+s,u).arc(t,u,s,0,Math.PI,!0).lineTo(t-s,i?u+.05:c+.02).stroke({width:n,color:r,cap:`round`})};d(.095,L),d(.055,13225684),e.arc(t,u,s,Math.PI*1.1,Math.PI*1.45).stroke({width:.018,color:16054008,cap:`round`}),e.roundRect(t-a/2,c,a,o,.06).fill(Yo(r,.72)),e.roundRect(t-a/2+.02,c+.015,a-.04,o*.62,.05).fill(r),e.moveTo(t-a/2+.06,c+.04).lineTo(t+a/2-.08,c+.04).stroke({width:.022,color:Yo(r,1.45),cap:`round`}),e.roundRect(t-a/2,c,a,o,.06).stroke({width:.035,color:L}),e.circle(t,c+.11,.034).fill(L),e.poly([t-.018,c+.12,t+.018,c+.12,t+.03,c+.205,t-.03,c+.205]).fill(L)}function Qo(e,t,n,r){e.circle(t,n,.47).fill({color:r,alpha:.13}).stroke({width:.035,color:r,alpha:.6});let[i,a]=[Math.cos(-.45)*1.3,Math.sin(-.45)*1.3],o=(e,r)=>[t+.02+e*i-r*a,n+e*a+r*i],[s,c]=o(-.2,.2),l=.5,u=(e,t)=>[s+(e*Math.cos(l)-t*Math.sin(l))*1.25,c+(e*Math.sin(l)+t*Math.cos(l))*1.25];e.moveTo(...o(-.2,.06)).lineTo(...u(-.09,0)).stroke({width:.018,color:L});let d=[...u(-.1,0),...u(-.04,-.07),...u(.13,-.07),...u(.13,.07),...u(-.04,.07)];e.poly(d).fill(Yo(r,.75)),e.poly([...u(-.07,-.01),...u(-.03,-.055),...u(.11,-.055),...u(.11,.02),...u(-.03,.02)]).fill(r),e.poly(d).stroke({width:.025,color:L,join:`round`}),e.circle(...u(-.035,0),.016).fill(L);let f=(t,n)=>{e.circle(...o(-.2,0),.1365).stroke({width:t,color:n}),e.moveTo(...o(-.1,0)).lineTo(...o(.3,0)).stroke({width:t,color:n,cap:`round`}),e.moveTo(...o(.2,0)).lineTo(...o(.2,.11)).moveTo(...o(.29,0)).lineTo(...o(.29,.13)).stroke({width:t*.95,color:n,cap:`square`})};f(.12,L),f(.068,Xo[1]),e.arc(...o(-.2,0),.1365,-.45+Math.PI*1.05,-.45+Math.PI*1.6).stroke({width:.024,color:Xo[2]}),e.moveTo(...o(-.08,-.014)).lineTo(...o(.27,-.014)).stroke({width:.022,color:Xo[2],cap:`round`})}function $o(e,t,n,r,i=9){let a=[],o=Y(r,3,7)*Math.PI*2;for(let s=0;s<i;s++){let c=o+s/i*Math.PI*2,l=n*(.84+.3*Y(r,s,11));a.push(e+Math.cos(c)*l,t+Math.sin(c)*l*.9)}return a}var es=[`no cover`,`half cover`,`three-quarters cover`,`total cover`],ts=g.from({vertex:Ji,fragment:Aa,name:`underground`}),ns=g.from({vertex:Ji,fragment:ja,name:`yardpave`}),rs=.62;function is(e,t,n){let r=e=>t>=e.x&&t<e.x+e.w&&n>=e.y&&n<e.y+e.h;return e.furniture.find(e=>r(e)&&!Ke.has(e.kind))??e.furniture.find(r)}function as(e,t,n){let[r,i]=[[0,-1],[1,0],[0,1],[-1,0]][e.back??0];return Math.abs(t-e.x-.5-r*.75)<(r?.25:.5)&&Math.abs(n-e.y-.5-i*.75)<(i?.25:.5)}function os(e,t,n=4){let r=Math.sin(e*127.1+t*311.7)*43758.5453;return Math.floor((r-Math.floor(r))*n)}var ss=new Set([`wall_banner`,`standing_banner`]);function cs(e,t,n=!1,r=0){return n?e===`boss chamber`?8220772:r>=10?10721414:r>=5?9997692:9076850:e===`boss chamber`?9274745:e===`sewer tunnel`||e===`service passage`?9076076:e===`arena floor`?ps:[`kitchen`,`scullery`,`baths`,`forge`,`brewhouse`].includes(e)?9407104:e===`courtyard`||e===`garth`?us:e===`inn yard`?9801603:e===`dirt yard`||e===`threshing floor`?10126951:e===`ballroom`?12291420:e===`battlements`||e===`wall walk`||e===`roof`?11051670:e===`open to below`?-1:e===`roof terrace`?ds:e===`stands`?9075300:Oo.has(e)?fs:t<0||`nave.sanctuary.crypt.ossuary.great hall.mess hall.dungeon.guardroom.armory.vault.chapel.oratory.courtroom.counting house.hall.entry hall.foyer.holding pen.beast pen.cell.warehouse floor.screens passage.mural passage.landing.entrance hall.gate passage.keep yard.well room.garrison.throne room.banqueting hall.royal chapel.stair hall.servants' hall.side chapel.shrine.chapter house.cloister walk.refectory.arcade.strongroom.warded vault.trophy hall.conservatory.scullery.larder.bathroom`.split(`.`).includes(e)?10327948:11041359}var ls=e=>e===10327948||e===9407104||e===11051670||e===9801603,us=8362582,ds=12889480,fs=11771256,ps=qe,[ms,hs]=[Ve[3],Ve[4]],gs=e=>Ve[e]??Ve[0],_s=new Set([us,ds,fs,ps,ms,hs]);function vs(e,t,n){if(_s.has(n))return[];if(!ls(n))return[1,2,3].map(n=>[[e,t+n/4],[e+1,t+n/4]]);let r=(t%2+2)%2;return[[[e,t+.5],[e+1,t+.5]],[[e+r*.5+.25,t],[e+r*.5+.25,t+.5]],[[e+(1-r)*.5+.25,t+.5],[e+(1-r)*.5+.25,t+1]]]}var ys=new Set([`battlements`,`wall walk`,`tower top`,Ue]),bs=new Set([`hall`,`corridor`,`landing`,`screens passage`,`mural passage`,`entrance hall`,`cloister walk`,`keep yard`,`nave`,`minstrels' gallery`,`gate passage`,`courtyard`,`long gallery`,`stair hall`,`hayloft`]);function xs(e){switch(e){case`bed`:case`cot`:return 8215100;case`rug`:return 9124410;case`hearth`:case`oven`:case`forge`:return 4867136;case`barrel`:case`keg_rack`:case`vat`:return 7227948;case`crate`:return 10123854;case`altar`:case`statue`:case`pillar`:case`sarcophagus`:case`bell`:return 12104358;case`cage`:return 5591629;case`trapdoor`:return 6965802;case`bath`:return 8364981;case`telescope`:case`anvil`:return 4146248;default:return 6176808}}var Ss=/keep|castle|tower|gate|temple|shrine|chapel|church|cathedral|abbey|monaster|bank|hall|guard|barrack|fort|lighthouse|prison|jail|citadel|palace|library|mausoleum|treasury|armou?ry|bastion|wall|arena/i,Cs=/barn|stable|mill|warehouse|shed|farm|cabin|hut|longhouse|boathouse|granary|yurt|lodge/i;function ws(e){return Ss.test(e)?5722956:Cs.test(e)?5126954:6773837}var Ts=11783121;function Es(e,t,n){let{x:r,y:i,w:a,h:o}=t;ee(e,[r,i,r+a,i,r+a,i+o,r,i+o],n,.6),e.rect(r,i,a,o).fill(8353642),e.rect(r+.09,i+.07,a-.2,o-.22).fill(12032620);for(let t=0;t<o;t++)for(let n of[.33,.67,1])t+n<o-.1&&e.moveTo(r+.09,i+t+n).lineTo(r+a-.11,i+t+n);e.stroke({width:.02,color:L,alpha:.45});for(let t=1;t<a;t++)e.moveTo(r+t,i+.07).lineTo(r+t,i+o-.15);for(let t=1;t<o;t++)e.moveTo(r+.09,i+t).lineTo(r+a-.11,i+t);e.stroke({width:.03,color:0,alpha:.3}),e.rect(r+.09,i+.07,a-.2,o-.22).stroke({width:.025,color:L,alpha:.7}),e.rect(r,i,a,o).stroke({width:.09,color:L})}function Ds(e,t,n,r,i){let a=(e,i)=>e<0||i<0||e>=n||i>=r||t.cells[i*n+e]<0?``:t.rooms[t.cells[i*n+e]].kind,o=(e,t)=>{for(let n=1;n<3;n++)for(let r=-n;r<=n;r++)for(let i=-n;i<=n;i++)if(a(e+i,t+r)===`arena floor`)return n;return 3},s=e=>!i||pa(e,i)>0,c=!1;for(let t=0;t<r;t++)for(let r=0;r<n;r++){if(a(r,t)!==`stands`)continue;let n=o(r,t);for(let[i,l,u,d]of[[r+1,t,[r+1,t],[r+1,t+1]],[r,t+1,[r,t+1],[r+1,t+1]]])a(i,l)===`stands`&&o(i,l)!==n&&s(u)&&s(d)&&(e.moveTo(...u).lineTo(...d),c=!0)}c&&e.stroke({width:ze[0],color:0,alpha:ze[1],cap:`square`})}function Os(e,{x:t,y:n,w:r,h:i},a){e.rect(t,n,r,i).fill(a?{color:1788536,alpha:.92}:{color:7321776,alpha:.55});let[o,s,c,l]=a?[3,.4,.3,.3]:[1,.5,.25,.25];for(let a=0;a<i;a++)for(let i=0;i<r;i++){let[r,u]=[t+i+.2+Y(t+i,n+a,o)*s,n+a+c+Y(t+i,n+a,o+1)*s];e.moveTo(r,u).lineTo(r+l,u)}e.stroke({width:.03,color:a?5212856:15005426,alpha:a?.5:.6})}var ks=[[0,-1],[1,0],[0,1],[-1,0]],As=3;function*js(e,t,n){let r=e.filter(e=>e.kind===37&&e.size>0).map(e=>Le(e.pts,64)).filter(e=>!(t&&e.kind===`sand_hatch`)),i=[];if(!r.length)return i;let a=$i.for(n),s=e=>e.kind===`platform`||e.kind.startsWith(`water_`);for(let e of new Set(r.map(e=>e.at.join()))){let t=r.filter(t=>t.at.join()===e),n=new k;n.position.set(...t[0].at),n.rotation=Math.atan2(t[0].axis[1],t[0].axis[0]),n.scale.set(64);let c=Math.round((-.75*Math.PI-n.rotation)/(Math.PI/4)),l=[Math.cos(c*Math.PI/4),Math.sin(c*Math.PI/4)],u=e=>({kind:e.kind,name:e.kind,x:e.x,y:e.y,w:e.w,h:e.h,cover:e.cover,blocks_move:(e.rules&1)>0,height_ft:e.height_ft}),d=new V;for(let e of t.filter(e=>e.kind.startsWith(`water_`)))Os(d,e,e.kind===`water_deep`);for(let e of t.filter(e=>e.kind===`platform`))Es(d,u(e),l);n.addChild(d);let f=0;for(let e of t){if(s(e))continue;let t=u(e),r=ks[e.back]??[0,-1],i=os(t.x,t.y,Se(t.kind)),d=a.get(`arena:${e.kind}:${e.w}x${e.h}:${i}:${(c%8+8)%8}:${e.back}`,e=>{f++,R().drawFurniture(e,t,l,i,r)||R().drawUnderProp(e,t,l,i,r)},[t.x,t.y]);if(f>=As&&(a.flush(),f=0,yield),!d)continue;let p=new o(d.texture);p.position.set(t.x+d.x,t.y+d.y),p.scale.set(1/64),n.addChild(p)}a.flush(),i.push(n)}return i}function Ms(e,t,n){for(let r of[0,1])for(let i=0;i<=n;i+=64){let a=[];for(let e=0;e<t.length;e+=2){let n=(e+2)%t.length,[o,s]=[t[e+r],t[n+r]];o>i!=s>i&&a.push(t[e+1-r]+(t[n+1-r]-t[e+1-r])*(i-o)/(s-o))}a.sort((e,t)=>e-t);for(let t=0;t+1<a.length;t+=2){let[o,s]=[Math.max(0,a[t]),Math.min(n,a[t+1])];o>=s||(r?e.moveTo(o,i).lineTo(s,i):e.moveTo(i,o).lineTo(i,s))}}e.stroke({width:1,color:L,alpha:.28,pixelLine:!0})}function Ns(e,t,n,r){let i=null;for(let a of e){if(a.kind!==37)continue;let e=Le(a.pts,64);if(r&&e.kind===`sand_hatch`)continue;let[o,s]=[(t-e.at[0])/64,(n-e.at[1])/64],[c,l]=[o*e.axis[0]+s*e.axis[1],s*e.axis[0]-o*e.axis[1]];c>=e.x&&l>=e.y&&c<e.x+e.w&&l<e.y+e.h&&(!i||i.kind===`platform`)&&(i=e)}if(!i)return null;let a=[i.rules&1?`blocks movement`:``,i.rules&2?`blocks sight`:``,i.rules&4?`difficult terrain`:``,i.kind===`platform`?`5 ft up`:i.height_ft>=5?`${i.height_ft} ft tall`:``];return{name:i.kind.replace(/_/g,` `),cover:i.cover,notes:a.filter(Boolean).join(` · `)}}var Ps=512,Fs=new Map,Is=new Set,Ls=new Set;function Rs(e){return Ls.add(e),()=>Ls.delete(e)}var zs=e=>Fs.has(e);function Bs(e){return Fs.get(e)||(Is.has(e)||(Is.add(e),Hs(e).then(t=>{Fs.set(e,t),Is.delete(e);for(let t of Ls)t(e)})),null)}async function Vs(e,t=Ps){let n=typeof e==`string`?e:URL.createObjectURL(e);try{let e=new Image;e.decoding=`async`,e.src=n,await e.decode();let r=e.naturalWidth||t,i=e.naturalHeight||t,a=Math.min(1,t/Math.max(r,i)),o=document.createElement(`canvas`);o.width=Math.max(1,Math.round(r*a)),o.height=Math.max(1,Math.round(i*a));let s=o.getContext(`2d`);return s.imageSmoothingQuality=`high`,s.drawImage(e,0,0,o.width,o.height),o}finally{typeof e!=`string`&&URL.revokeObjectURL(n)}}async function Hs(e){try{let t=await Xe(e);if(t)return l.from(await Vs(t))}catch{}return Ws()}var Us=null;function Ws(){if(Us)return Us;let e=document.createElement(`canvas`);e.width=e.height=64;let t=e.getContext(`2d`);return t.fillStyle=`rgba(120, 96, 70, 0.55)`,t.strokeStyle=`#2b241d`,t.lineWidth=3,t.setLineDash([6,4]),t.beginPath(),t.arc(32,32,28,0,Math.PI*2),t.fill(),t.stroke(),t.fillStyle=`#f5ecd6`,t.font=`bold 34px Georgia, serif`,t.textAlign=`center`,t.textBaseline=`middle`,t.fillText(`?`,32,34),Us=l.from(e),Us}var Gs=null,Ks=null;function qs(){if(Ks)return Ks;let e=new Uint8Array(1048576);for(let t=0;t<262144;t++){let n=t^2654435769;n=Math.imul(n^n>>>16,2146121005),n=Math.imul(n^n>>>15,2221713035),n^=n>>>16,e[t*4]=n&255,e[t*4+1]=n>>>8&255}return Ks=e}function Js(){return Gs||(Gs=new i({resource:qs(),width:512,height:512,format:`rgba8unorm`,alphaMode:`no-premultiply-alpha`,scaleMode:`linear`,addressMode:`repeat`}),Gs)}function Ys(e,t,n=96){let r=Math.max(1,Math.ceil(Math.sqrt(t.length))),i=Math.max(1,Math.ceil(t.length/r)),a=new k,o=new Map;t.forEach(({key:e,node:t},i)=>{let s=t.getLocalBounds();if(s.width<=0||s.height<=0)return;let c=(n-4)/Math.max(s.width,s.height),[l,u]=[s.width*c,s.height*c],[d,f]=[i%r*n+(n-l)/2,Math.floor(i/r)*n+(n-u)/2];t.scale.set(c),t.position.set(d-s.x*c,f-s.y*c),a.addChild(t),o.set(e,[Math.floor(d),Math.floor(f),Math.ceil(l),Math.ceil(u)])});let s=e.extract.canvas({target:a,frame:new x(0,0,r*n,i*n),resolution:1,clearColor:[0,0,0,0]});return a.destroy({children:!0}),{canvas:s,rects:o}}var Xs=new WeakMap;function Zs(e,t,n){let r=Xs.get(e);r||Xs.set(e,r=new Map);let i=r.get(t);return i||(i=new Promise((e,t)=>{let r=()=>{try{e(n())}catch(e){t(e)}};`requestIdleCallback`in window?requestIdleCallback(r,{timeout:500}):setTimeout(r,0)}),r.set(t,i),i.catch(()=>r.delete(t))),i}function Qs(e,t,n){let r=e.getContext(`2d`),i=t.rects.get(n);if(!r||(r.clearRect(0,0,e.width,e.height),!i))return!1;let[a,o,s,c]=i,l=Math.min(e.width/s,e.height/c),[u,d]=[s*l,c*l];return r.drawImage(t.canvas,a,o,s,c,(e.width-u)/2,(e.height-d)/2,u,d),!0}var $s=`#version 300 es
// Straight-alpha vertex colour, premultiplied, times the container's tint and alpha. Roof faces
// (code >= 0: material + 16 × weathering 0-15, \`battlePrep\` MeshBuilder) are patterned in roof-local
// feet: u along the courses (stored × d, divided back so a cone's or dome's run along the rays to its
// apex), v up the slope from the eave. Painted cartoon: the vertex colour's matte shade (lit NW slope
// lighter) times three close flat tones stepped by course or patch (no tone per piece), big pieces drawn
// with sparse lines in a darker tone of the material (not ink), detail fading to flat courses, then the
// flat colour, before it can shimmer. Lines (code -2 - half width, \`colormesh.vert\`) are antialiased
// across: vRoof.x the distance from the middle, y the half width (screen px).
precision highp float;

in vec4 vColor;
in vec3 vRoof;
flat in float vCode;

out vec4 finalColor;

uniform vec4 uColor;
uniform float uPxPerSq;

float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
}

// Coverage of a line w ft wide at distance d ft from its middle, antialiased over a pixel (px ft).
float ln(float d, float w, float px) {
    return 1.0 - smoothstep(0.5 * (w - px), 0.5 * (w + px), d);
}

// A step from 0 to 1 at e, antialiased over w (a pixel in x's units).
float stp(float e, float x, float w) {
    return smoothstep(e - 0.5 * w, e + 0.5 * w, x);
}

// Three close flat tones from a course's or patch's hash.
float tone3(float h) {
    return h < 0.34 ? 0.94 : h < 0.67 ? 1.0 : 1.055;
}

// Row n's pieces across: about w ft wide (jit: up to that fraction wider or narrower), offset half a piece
// from the row below, plus up to jit of a piece.
float rowX(float u, float n, float w, float jit) {
    return u / (w * (1.0 + jit * (hash(vec2(n, 3.7)) - 0.5))) + 0.5 * mod(n, 2.0) + jit * hash(vec2(n, 8.1));
}

// Rows of rounded scallops (\`rowX\`) h ft tall: row n's lower edge hangs drop ft at a piece's middle.
// Returns (row, x in pieces, ft up from its own edge, ft down to the next row's edge).
vec4 scallops(float u, float v, float w, float h, float drop, float jit) {
    float n = floor(v / h);
    float eu = (n + 1.0) * h - drop * sin(3.14159 * fract(rowX(u, n + 1.0, w, jit)));
    float x;
    if (v >= eu) {
        n += 1.0;
        x = rowX(u, n, w, jit);
        eu = (n + 1.0) * h - drop * sin(3.14159 * fract(rowX(u, n + 1.0, w, jit)));
    } else x = rowX(u, n, w, jit);
    float e0 = n * h - drop * sin(3.14159 * fract(x));
    return vec4(n, x, v - e0, eu - v);
}

void main() {
    vec3 col = vColor.rgb;
    float a = vColor.a;
    if (vCode < -1.5) {
        // A line at least a pixel wide, thinner ones fainter.
        float hw = vRoof.y;
        a *= clamp(max(hw, 0.5) + 0.5 - abs(vRoof.x), 0.0, 1.0) * min(1.0, 2.0 * hw);
    } else if (vCode >= 0.0) {
        int ci = int(vCode + 0.5);
        int mat = ci & 15;
        float wear = float(ci >> 4) / 15.0;
        float pxFt = uPxPerSq / 5.0;
        float px = 1.0 / pxFt;
        float u = vRoof.x / max(vRoof.z, 1e-3);
        float v = vRoof.y;
        vec2 p = vec2(u, v);
        if (mat == 12) {
            // Soot round a chimney (u, v: from its middle, 1 at the rim): one soft smudge.
            a *= 0.6 * (1.0 - smoothstep(0.15, 1.0, length(p)));
        } else {
            // Matte: saturation at most 0.55 at the same value (copper and glazed tile, dustier: 0.5).
            float mx = max(col.r, max(col.g, col.b));
            float sat = (mx - min(col.r, min(col.g, col.b))) / max(mx, 1e-3);
            float cap = mat == 0 ? 0.45 : mat == 6 || mat == 7 ? 0.42 : 0.55;
            if (sat > cap) col = mx - (mx - col) * (cap / sat);
            // The pieces' size (ft; shrinking toward a cone's or dome's apex): under ~4 px the drawing fades
            // to the flat colour.
            float size = mat == 0 ? 4.0 : mat == 1 ? 3.4 : mat == 2 ? 4.8 : mat == 3 ? 3.0 : mat == 4 ? 4.4 : mat <= 6 ? 4.4 : mat == 7 ? 2.8 : mat == 9 ? 5.5 : mat == 10 ? 2.2 : mat == 13 ? 2.8 : 8.0;
            float sp = size * pxFt * min(vRoof.z, 1.0);
            // (Clay's scale rows go sooner: at a wide zoom they alias into hatching.)
            float k = mat == 2 ? smoothstep(8.0, 13.0, sp) : smoothstep(4.0, 7.0, sp);
            // (Scallops and piece joints go first, to flat courses.)
            float kp = mat == 2 ? smoothstep(13.0, 20.0, sp) : smoothstep(8.0, 14.0, sp);
            if (k > 0.0) {
                vec3 c = col;
                float s = 1.0;
                // Lines: a darker tone of the material (not ink), never under most of a pixel wide.
                float lw = max(0.13, 0.8 * px);
                // A slight hand wobble along the courses.
                float wob = 0.09 * sin(u * 0.83) + 0.05 * sin(u * 2.1 + 1.3);
                // The piece's hash (patched ones), -1 where there are no pieces.
                float tile = -1.0;
                // Moss takes to it (not metal, glaze or plaster).
                // The hand's finer strokes: only close in (from afar they are dirt).
                float ks = smoothstep(4.2, 7.0, pxFt);
                bool mossy = mat <= 4 || mat == 9 || mat == 10;
                if (mat == 0) {
                    // Thatch: bundles of straw side by side, short strokes down the slope, and every 6 ft or so a
                    // course's broken, uneven lip with its shade under it and its straws' ends lit over it.
                    s = 1.0 + 0.045 * sin(u * 1.15 + 1.7 * sin(u * 0.37)) + 0.025 * sin(u * 0.53 + v * 0.3);
                    float cu = floor(u / 0.95);
                    float vv = v / 3.0 + hash(vec2(cu, 4.0));
                    vec2 sc = vec2(cu, floor(vv));
                    float sh = hash(sc);
                    float fv = fract(vv) * 3.0;
                    float sx = abs(fract(u / 0.95) - 0.3 - 0.4 * hash(sc + 7.0)) * 0.95 + 0.05 * abs(fv - 1.2);
                    s *= 1.0 - ks * (sh < 0.35 ? 0.27 : sh < 0.65 ? 0.14 : 0.0) * ln(sx, lw * 1.2, px) * step(0.25, fv) * step(fv, 1.3 + 1.5 * fract(sh * 7.0));
                    float lip = v + 0.45 * sin(u * 0.61 + 2.0 * sin(u * 0.23)) + 0.2 * sin(u * 1.7) + 0.1 * ks * sin(u * 5.1);
                    float row = floor(lip / 6.0);
                    float fl = lip - row * 6.0;
                    // (Its ends fading out, one in seven or so left out: unbroken they read as sand ripples.)
                    float lx = u / 9.0 + hash(vec2(row, 21.0));
                    float part = hash(vec2(floor(lx), row + 11.0)) < 0.15 ? 0.0 : smoothstep(0.02, 0.14, min(fract(lx), 1.0 - fract(lx)));
                    s *= 1.0 - 0.11 * part * smoothstep(4.6, 6.0, fl);
                    s *= 1.0 + 0.07 * part * smoothstep(1.3, 0.4, fl);
                    s *= 1.0 - 0.18 * part * ln(fl, lw * 1.4, px);
                } else if (mat == 1) {
                    // Slate: big offset rectangles in two soft tones, a course line under each row and a joint
                    // between slates, the next course's shadow on its top.
                    float vv = v + wob;
                    float row = floor(vv / 3.2);
                    float x = u / 4.4 + 0.5 * mod(row, 2.0);
                    float fx = fract(x);
                    float fv = fract(vv / 3.2) * 3.2;
                    // (A tone per patch of 3 slates by 3 courses, two tones; no patched slates.)
                    s = (hash(vec2(floor(floor(x) / 3.0), floor(row / 3.0))) < 0.5 ? 0.975 : 1.025) * mix(1.0, 0.92, stp(2.65, fv, px));
                    s *= 1.0 - 0.26 * ln(fv, lw, px);
                    s *= 1.0 - 0.2 * kp * ln(min(fx, 1.0 - fx) * 4.4, lw, px);
                } else if (mat == 2) {
                    // Clay tile: a few chunky rows of rounded scallops, each lit on one flank and shaded on the
                    // other in flat tones, its lower rim drawn.
                    // (Scales a little uneven in size and offset; the rim a mid brown, not ink.)
                    vec4 q = scallops(u, v + wob, 4.8, 4.2, kp, 0.25);
                    float fx = fract(q.y);
                    tile = hash(vec2(floor(q.y), q.x));
                    s = mix(1.0, fx < 0.32 ? 1.08 : fx < 0.7 ? 1.0 : 0.9, kp) * mix(0.86, 1.0, stp(0.8, q.w, px));
                    c = mix(c, vec3(0.45, 0.31, 0.23) / max(s, 0.5), 0.55 * ln(q.z, lw * 1.2, px));
                } else if (mat == 13) {
                    // Barrel tile: half-round rows down the slope, lit along one flank, the gutter between in shade, each
                    // tile's end a little lip over the next, neighbours' staggered.
                    // (By hand: rows a little crooked, some gutters faint, breaking off here and there.)
                    float x = u / 2.8 + 0.05 * sin(v * 0.55 + 2.0 * sin(u * 0.2)) + 0.03 * sin(v * 1.3 + u);
                    float col0 = floor(x);
                    float fx = x - col0;
                    float vv = v / 3.6 + hash(vec2(col0, 6.0)) + 0.13 * sin(3.14159 * fx);
                    float fv = fract(vv) * 3.6;
                    tile = hash(vec2(col0, floor(vv)));
                    s = (tile < 0.4 ? 0.965 : tile < 0.8 ? 1.0 : 1.045) * mix(1.0, fx < 0.3 ? 1.08 : fx < 0.62 ? 1.02 : 0.94, kp);
                    float gut = floor(x + 0.5);
                    float ink = 0.1 + 0.17 * hash(vec2(gut, 8.0));
                    if (hash(vec2(gut, floor(v / 6.0 + hash(vec2(gut, 2.0))))) < 0.22) ink *= 0.25;
                    s *= 1.0 - ink * ln(min(fx, 1.0 - fx) * 2.8, lw * 1.5, px);
                    // (A few tiles' ends from afar, all close in.)
                    s *= 1.0 - 0.2 * max(ks, tile < 0.3 ? 1.0 : 0.0) * ln(min(fv, 3.6 - fv), lw, px);
                } else if (mat == 3) {
                    // Wood shingle: uneven courses of odd-width shingles, close tones.
                    // (Its courses broken every 7 ft or so: unbroken they read as floorboards.)
                    float vv = v + wob + 0.9 * hash(vec2(floor(u / 7.0), 3.0));
                    float row = floor(vv / 2.6);
                    float x = u / 2.4 + 0.37 * row + 0.3 * hash(vec2(row, 5.0));
                    x += 0.25 * sin(x * 1.9 + row * 1.7);
                    tile = hash(vec2(floor(x), row));
                    float fx = fract(x);
                    float fv = fract(vv / 2.6 + 0.12 * (tile - 0.5)) * 2.6;
                    // (A tone per course.)
                    s = mix(1.0, tone3(hash(vec2(row, 2.0))), 0.45) * mix(1.0, tone3(tile), 0.55 * kp) * mix(1.0, 0.9, stp(2.05, fv, px));
                    s *= 1.0 - 0.18 * ln(fv, lw, px);
                    s *= 1.0 - 0.34 * kp * ln(min(fx, 1.0 - fx) * 2.4, lw, px);
                } else if (mat == 4) {
                    // Turf: a few soft greener patches with uneven edges, small grass tufts, now and then a flower.
                    vec2 pc = floor(p / 8.0);
                    float ph = hash(pc + 17.0);
                    vec2 po = p - (pc + 0.35 + 0.3 * vec2(ph, hash(pc + 5.0))) * 8.0;
                    float pd = length(po * vec2(0.8, 1.15)) + 0.4 * sin(po.x * 1.3 + ph * 9.0) + 0.3 * sin(po.y * 1.9 + ph * 5.0);
                    float patchy = ph < 0.6 ? 1.0 - smoothstep(1.4, 3.6, pd) : 0.0;
                    c *= mix(vec3(1.0), ph < 0.4 ? vec3(0.95, 1.05, 0.88) : vec3(1.05, 1.02, 0.94), patchy);
                    vec2 cell = floor(p / 3.6);
                    float fh = hash(cell + 31.0);
                    vec2 o = p - (cell + 0.3 + 0.4 * vec2(hash(cell + 3.0), fract(fh * 13.0))) * 3.6;
                    // (Three blades fanned up the slope from one foot.)
                    float blades = max(ln(abs(o.x), lw * 1.3, px), ln(abs(abs(o.x) - 0.6 * o.y), lw * 1.3, px)) * step(0.0, o.y) * step(o.y, 1.15 - 0.5 * abs(o.x));
                    if (fh < 0.42) s *= 1.0 - 0.24 * ks * blades;
                    else if (fh > 0.97) c = mix(c, (fh > 0.985 ? vec3(0.84, 0.81, 0.68) : vec3(0.78, 0.66, 0.34)) / max(s, 0.5), ln(length(o), 0.36, px));
                } else if (mat <= 6) {
                    // Lead and copper: a few standing seams down the slope (lit, a shadow beside); copper in flat
                    // patches of verdigris.
                    // (A slight hand wobble down the seams.)
                    float x = (u + 0.12 * sin(v * 0.7 + u * 0.3)) / 4.4;
                    float d = fract(x) * 4.4;
                    tile = hash(vec2(floor(x), floor(v / 7.0)));
                    s = (tile < 0.5 ? 0.98 : 1.02) * (1.0 + 0.12 * ln(d, lw * 1.6, px) - 0.18 * ln(abs(d - 0.3), lw * 1.3, px));
                    // (Copper: flat patches of verdigris, two bays by a course.)
                    if (mat == 6 && hash(vec2(floor(floor(x) / 2.0), floor(v / 9.0)) + 31.0) > 0.55) c *= vec3(1.06, 1.055, 1.02);
                } else if (mat == 7) {
                    // Glazed tile: neat offset rows of big tiles in three tones, a flat sheen on each.
                    float vv = v + wob;
                    vec2 gq = vec2((u + 0.1 * sin(v * 0.9)) / 2.8 + 0.5 * mod(floor(vv / 2.8), 2.0), vv / 2.8);
                    vec2 f = fract(gq);
                    tile = hash(floor(gq));
                    // (A tone per patch of 3 tiles by 2 rows.)
                    s = tone3(hash(floor(floor(gq) / vec2(3.0, 2.0)))) * mix(1.0, ((1.0 - f.x) * f.y > 0.55 ? 1.06 : 1.0) * (f.y > 0.82 ? 0.92 : 1.0), kp);
                    s *= 1.0 - 0.26 * ln(min(min(f.x, 1.0 - f.x) * kp + (1.0 - kp), min(f.y, 1.0 - f.y)) * 2.8, lw, px);
                } else if (mat == 9) {
                    // Hide / felt: a few big skins, no two alike, each lapping over the one below: a soft shade under its
                    // lap, a pale sewn seam, stitches across it close in. (Dark seams read as paving.)
                    float vv = v + 0.9 * sin(u * 0.31 + 1.3 * sin(u * 0.13)) + 0.35 * sin(u * 0.9);
                    float row = floor(vv / 12.0);
                    float hy = vv - row * 12.0;
                    float x = rowX(u + 1.1 * sin(vv * 0.42 + row * 2.1) + 0.3 * sin(vv * 1.3), row, 15.0, 0.6);
                    float hx = fract(x);
                    s = mix(1.0, tone3(hash(vec2(floor(x), row))), 0.8);
                    float seam = min(min(hy, 12.0 - hy), min(hx, 1.0 - hx) * 15.0);
                    s *= 1.0 - 0.13 * max(smoothstep(9.6, 12.0, hy), smoothstep(0.86, 1.0, hx));
                    s *= 1.0 + 0.2 * ln(seam, lw * 1.3, px);
                    float along = min(hy, 12.0 - hy) < min(hx, 1.0 - hx) * 15.0 ? u : v;
                    float st = fract(along / 1.5);
                    s *= 1.0 - 0.24 * ks * ln(min(st, 1.0 - st) * 1.5, lw * 1.2, px) * step(seam, 0.45);
                } else if (mat == 10) {
                    // Plank: broad boards down the slope in three tones, seams, butt joints on a board in three, a grain
                    // stroke on each board.
                    float x = u / 2.2;
                    float fx = fract(x);
                    float bh = hash(vec2(floor(x), 9.0));
                    float e = fract(v / 9.0 + bh);
                    tile = hash(vec2(floor(x), floor(v / 9.0 + bh)));
                    // (A tone per 3 boards.)
                    s = tone3(hash(vec2(floor(floor(x) / 3.0), 4.0)));
                    s *= 1.0 - 0.28 * ln(min(fx, 1.0 - fx) * 2.2, lw, px);
                    s *= 1.0 - 0.24 * step(0.65, bh) * ln(min(e, 1.0 - e) * 9.0, lw, px);
                    float gx = abs(fx - 0.3 - 0.4 * fract(tile * 5.1)) * 2.2;
                    s *= 1.0 - 0.12 * kp * ln(gx, lw, px) * step(0.15, e) * step(e, 0.7);
                } else {
                    // Flat clay and whitewash: smooth plaster, a few soft painted patches.
                    if (mat == 8) c *= vec3(1.03, 1.0, 0.96);
                    vec2 cell = floor(p / 16.0);
                    float ph = hash(cell + 61.0);
                    if (ph < 0.42) {
                        vec2 o = p - (cell + 0.35 + 0.3 * vec2(hash(cell + 63.0), hash(cell + 67.0))) * 16.0;
                        float r = 3.6 + 1.8 * fract(ph * 17.0);
                        float d = length(o * vec2(0.8, 1.15)) + 0.7 * sin(o.x * 0.7 + ph * 20.0) + 0.5 * sin(o.y * 0.9 + ph * 31.0);
                        s = mix(1.0, ph < 0.21 ? 0.955 : 1.035, 1.0 - smoothstep(r - 2.2, r + 0.6, d));
                    }
                    // A few soft patches of hatching (the hand's strokes on a flat roof, so it reads as a
                    // surface, not a floor plan): diagonal strokes 1.4 ft apart, gone before they alias.
                    vec2 hc = floor(p / 7.0);
                    float hp = hash(hc + 71.0);
                    if (hp < 0.35) {
                        vec2 o = p - (hc + 0.3 + 0.4 * vec2(hash(hc + 73.0), hash(hc + 79.0))) * 7.0;
                        float r = 1.8 + 0.9 * fract(hp * 23.0);
                        float m = 1.0 - smoothstep(r - 0.7, r, length(o * vec2(0.8, 1.2)));
                        float f = fract((o.x + o.y) / 1.4);
                        s *= 1.0 - 0.09 * m * kp * smoothstep(4.0, 7.0, 1.4 * pxFt) * ln(min(f, 1.0 - f) * 1.4, lw, px);
                    }
                }
                if (wear > 0.05) {
                    // A patched piece of a slightly different flat tone here and there; a few soft painted moss
                    // blobs (a darker smudge where moss won't take).
                    if (tile >= 0.0) {
                        float t2 = fract(tile * 13.7);
                        if (t2 < wear * wear * 0.03) s *= 0.9;
                        else if (t2 < wear * wear * 0.06) {
                            s *= 1.07;
                            c *= vec3(1.03, 1.0, 0.96);
                        }
                    }
                    vec2 mc = floor(p / 9.0);
                    // (Only old roofs, and few blobs on them: spread evenly they read as polka dots.)
                    if (hash(mc + 41.0) < max(0.0, wear - 0.6) * 0.3) {
                        vec2 o = p - (mc + 0.5) * 9.0 - 2.0 * (vec2(hash(mc + 43.0), hash(mc + 47.0)) - 0.5);
                        float r = 1.2 + 0.8 * hash(mc + 53.0);
                        float d = min(length(o), length(o - vec2(0.55, 0.3) * r) + 0.2);
                        // (Soft, and gone before a wide zoom smudges them.)
                        float mm = (1.0 - smoothstep(r - 0.8, r + 0.2, d)) * kp;
                        if (mossy) c = mix(c, vec3(0.42, 0.45, 0.3) / max(s, 0.5), mm * 0.32);
                        else s *= 1.0 - 0.05 * mm;
                    }
                }
                col = mix(col, c * s, k);
            }
        }
    }
    finalColor = vec4(col * a, a) * uColor;
}
`,ec=`#version 300 es
// Pre-tessellated, vertex-coloured triangles (battlemap roofs), in chunk pixels; roof faces carry
// their pattern's coordinates and code (\`battlePrep\` MeshBuilder.vert). Lines (code -2 - half width) have
// their vertices on the middle, the unit normal in xy and the side in w (±2 for ink): widened here to at
// least a screen pixel and a pixel more to antialias (\`colormesh.frag\`); ink never thinner than at 29 px a
// square, as the mipmapped sprites' outlines hold their weight.

in vec2 aPos;
in vec4 aColor;
in vec4 aRoof;

out vec4 vColor;
out vec3 vRoof;
flat out float vCode;

uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
uniform float uPxPerSq;

void main() {
    mat3 m = uWorldTransformMatrix * uTransformMatrix;
    vColor = aColor;
    vRoof = aRoof.xyw;
    vCode = aRoof.z;
    vec2 pos = aPos;
    if (aRoof.z > -1.5 && aRoof.z < -1.1) {
        // (A small shape's ink under it, \`MeshBuilder.ink\`: out by its width, never under a screen pixel.)
        pos += aRoof.xy * max(aRoof.w, 64.0 / uPxPerSq);
    }
    if (aRoof.z < -1.5) {
        // (Screen px per chunk px: the battlemap's 64 a square.)
        float sc = uPxPerSq / 64.0;
        float side = sign(aRoof.w);
        float hw = (-2.0 - aRoof.z) * (abs(aRoof.w) > 1.5 ? max(1.0, 29.0 / uPxPerSq) : 1.0);
        float e = max(hw, 0.5 / sc) + 1.0 / sc;
        pos += aRoof.xy * (side * e);
        vRoof = vec3(side * e * sc, hw * sc, 0.0);
    }
    gl_Position = vec4((uProjectionMatrix * m * vec3(pos, 1.0)).xy, 0.0, 1.0);
}
`;function tc(e,t,n,r,i){let a=0;n[0]=0,r[0]=-1/0,r[1]=1/0;for(let i=1;i<t;i++){if(e[i]>=0x56bc75e2d63100000&&e[n[a]]>=0x56bc75e2d63100000)continue;let t=(e[i]+i*i-(e[n[a]]+n[a]*n[a]))/(2*i-2*n[a]);for(;t<=r[a];)a--,t=(e[i]+i*i-(e[n[a]]+n[a]*n[a]))/(2*i-2*n[a]);a++,n[a]=i,r[a]=t,r[a+1]=1/0}a=0;for(let o=0;o<t;o++){for(;r[a+1]<o;)a++;let t=o-n[a];i[o]=t*t+e[n[a]]}}function nc(e,t,n,r,i,a,o,s){let[c,l]=[(a+8)*r,(o+8)*r],u=new Float32Array(c*l).fill(0x56bc75e2d63100000),d=(i-4)*r;for(let r=0;r<l;r++){let i=r+d;if(!(i<0||i>=n))for(let n=0;n<c;n++){let a=n+d;a>=0&&a<t&&e[i*t+a]>.5&&(u[r*c+n]=0)}}for(let e=0;e<o;e++)for(let t=0;t<a;t++)if(s(t,e))for(let n=(e+4)*r;n<(e+4+1)*r;n++)u.fill(0,n*c+(t+4)*r,n*c+(t+4+1)*r);let f=Math.max(c,l),p=new Float32Array(f),m=new Float32Array(f),h=new Int32Array(f),g=new Float32Array(f+1);for(let e=0;e<c;e++){for(let t=0;t<l;t++)p[t]=u[t*c+e];tc(p,l,h,g,m);for(let t=0;t<l;t++)u[t*c+e]=m[t]}let _=new Uint8Array(c*l),v=255/(8*r);for(let e=0;e<l;e++){let t=e*c;for(let e=0;e<c;e++)p[e]=u[t+e];tc(p,c,h,g,m);for(let e=0;e<c;e++)_[t+e]=Math.min(255,Math.sqrt(m[e])*v+.5)|0}return _}var X={Plain:0,Dwarven:1,Ashlar:2,Basalt:3,Dusty:4,Brick:5,Marble:6,Earth:7,Natural:8},Z=(e,t,n,r)=>({style:e,stone:t,coping:n,rock:r,feel:0,tint:[1,1,1]}),rc=Z(X.Plain,[.58,.55,.5],[.56,.53,.48],[.28,.27,.25]),ic=Z(X.Dwarven,[.64,.56,.45],[.6,.52,.41],[.29,.26,.22]),ac=Z(X.Ashlar,[.52,.54,.57],[.5,.52,.55],[.27,.28,.3]),oc=Z(X.Basalt,[.4,.32,.34],[.38,.27,.27],[.27,.23,.24]),sc=Z(X.Dusty,[.68,.64,.56],[.7,.66,.58],[.42,.4,.36]),cc=Z(X.Dusty,[.72,.68,.58],[.74,.7,.6],[.42,.4,.36]),lc=Z(X.Brick,[.5,.5,.42],[.46,.5,.36],[.26,.29,.23]),uc=Z(X.Marble,[.6,.59,.57],[.72,.7,.67],[.29,.29,.3]),dc=Z(X.Earth,[.52,.45,.36],[.5,.41,.31],[.45,.38,.3]),fc=Z(X.Natural,[.58,.55,.5],[.56,.53,.48],[.29,.27,.245]),pc=Z(X.Natural,[.58,.55,.5],[.56,.53,.48],[.3,.26,.22]),mc=Z(X.Natural,[.58,.55,.5],[.56,.53,.48],[.26,.225,.21]),hc=Z(X.Dwarven,[.52,.47,.42],[.48,.43,.38],[.26,.225,.21]),gc=Z(X.Basalt,[.5,.42,.38],[.46,.36,.32],[.26,.225,.21]),_c={...Z(X.Natural,[.58,.55,.5],[.56,.53,.48],[.6,.7,.8]),feel:4},vc=[{rock:[.25,.3,.215],tint:[.9,1,.86]},{rock:[.36,.3,.215],tint:[1.1,.99,.8]},{rock:[.3,.325,.36],tint:[.92,.99,1.07]}];function yc(e,t,n=0){let r=bc(e,t);if(e!==`cave`||n<1||n>3||r.feel===4)return r;let i=vc[n-1];return{...r,rock:i.rock,tint:i.tint,feel:n}}function bc(e,t){if(e===`sewer`)return lc;switch(t){case`dwarven_hall`:return ic;case`collapsed_fortress`:return ac;case`cult_sanctum`:return oc;case`ossuary`:case`catacombs`:return cc;case`crypt`:case`tomb`:return sc;case`temple`:case`sunken_temple`:case`wizard_lair`:return uc;case`goblin_warren`:case`bandit_hideout`:return dc;case`ice`:return _c;case`forge`:return hc;case`fire_temple`:return gc}return e===`catacombs`?cc:e===`crypt`?sc:e===`cave`?fc:e===`mine`?pc:e===`lava tube`?mc:rc}var xc=new WeakMap,Sc=new WeakMap;function Cc(e,t,n){let r=xc.get(e);if(r)return r;let i=new Uint8Array(t*n),a=(e,r,a)=>{e<t&&r<n&&(i[r*t+e]|=a)};for(let{a:t,b:n}of e.walls){let[e,r,i,o]=[Math.min(t[0],n[0]),Math.min(t[1],n[1]),Math.max(t[0],n[0]),Math.max(t[1],n[1])];if(e===i)for(let t=r;t<o;t++)a(e,t,1);else for(let t=e;t<i;t++)a(t,r,2)}let o=e.doors.flatMap((e,n)=>{if(e.kind!==`secret`)return[];let[,[r,i]]=fa(e);return[{door:n,at:i*t+r,bit:e.a[0]===e.b[0]?1:2}]});for(let r of e.doors){let[,[e,a]]=fa(r);e<t&&a<n&&(i[a*t+e]&=~(r.a[0]===r.b[0]?1:2))}return xc.set(e,r={shut:i,secret:o}),r}function wc(e,t,n,r,i){let a=new Uint8Array(t*n),o=i.filter(t=>e.cells[t]>=0);for(let e of o)a[e]=1;let s=t=>{e.cells[t]<0||a[t]||(a[t]=1,o.push(t))};for(let e=0;e<o.length;e++){let i=o[e],a=i%t;a>0&&!(r[i]&1)&&s(i-1),i>=t&&!(r[i]&2)&&s(i-t),a+1<t&&!(r[i+1]&1)&&s(i+1),i+t<t*n&&!(r[i+t]&2)&&s(i+t)}return a}function Tc(e,t,n,r){let i=e.entry_level,a=e.levels[i],{nx:o,ny:s}=e,c={shown:e,hidden:null};if(!a?.doors.some(e=>e.kind===`secret`))return c;let l=Cc(a,o,s),u=l.secret.filter(e=>!t(e.door));if(!u.length)return c;let d=l.shut.slice();for(let e of u)d[e.at]|=e.bit;let f=r.get(e.id)??new Set,p=[...f];for(let e=0;e<o*s;e++)a.rooms[a.cells[e]]?.kind===`sewer tunnel`&&p.push(e);let m=wc(a,o,s,d,p),h=n.map(([e,t])=>[Math.floor(e),Math.floor(t)]).filter(([e,t])=>e>=0&&t>=0&&e<o&&t<s).map(([e,t])=>t*o+e).filter(e=>a.cells[e]>=0&&!m[e]);if(h.length){let t=wc(a,o,s,d,h);for(let e=0;e<o*s;e++)t[e]&&f.add(e);r.set(e.id,f),p=[...p,...f],m=wc(a,o,s,d,p)}let g=u.map(e=>e.door).join()+`|`+[...f].join(),_=Sc.get(e);if(_?.key===g)return _;let v=wc(a,o,s,l.shut,p).map((e,t)=>e&&!m[t]?1:0),y=v.includes(1)?{key:g,hidden:v,shown:{...e,levels:e.levels.map((e,t)=>t===i?Ec(e,v,o,s):e)}}:{key:g,...c};return Sc.set(e,y),y}function Ec(e,t,n,r){let i=(e,i)=>e>=0&&i>=0&&e<n&&i<r&&t[i*n+e]===1,a=e.cells.map((e,n)=>t[n]?-1:e),o=new Set(a);return{...e,cells:a,rooms:e.rooms.map((e,t)=>o.has(t)?e:{...e,shape:void 0}),walls:e.walls.flatMap(e=>{let t=Math.round(Math.abs(e.b[0]-e.a[0])+Math.abs(e.b[1]-e.a[1])),[n,r]=[Math.sign(e.b[0]-e.a[0]),Math.sign(e.b[1]-e.a[1])],a=Array.from({length:t},(t,i)=>({...e,a:[e.a[0]+n*i,e.a[1]+r*i],b:[e.a[0]+n*(i+1),e.a[1]+r*(i+1)]})).filter(e=>!fa(e).some(([e,t])=>i(e,t)));return a.length===t?[e]:a}),doors:e.doors.map(e=>fa(e).some(([e,t])=>i(e,t))?{...e,kind:`arch`,lock:void 0}:e),furniture:e.furniture.filter(e=>!i(e.x,e.y)),links:e.links?.filter(e=>!i(e.x,e.y))}}var Dc=5,Oc=1,kc=.9,Ac=.1,jc=.25,Mc=2,Nc=63.5,Pc=.4,Fc=20,Ic={water_shallow:0,water_deep:1,chasm:2,rubble_slope:3},Lc=new Set([`dungeon`,`crypt`,`catacombs`,`deep dungeons`]);function Rc(e){return e===`cave`?1:e===`lava tube`?.85:e===`mine`?.45:Lc.has(e)?0:.06}function zc(e,t,n){if(t===`ring corridor`)return 10;if(t===`sewer tunnel`||t===`service passage`)return 3;if(e===`sewer`){if(t===`ossuary`||t===`burial niches`||t===`grave stair`)return 11;if(t===`collapsed street`||t===`ruined hall`||t===`sunken stair`)return 8}return n===`ice`?9:e===`cave`?0:n===`goblin_warren`||n===`bandit_hideout`?2:t===`boss chamber`?5:n===`cult_sanctum`?6:n===`temple`||n===`sunken_temple`||n===`wizard_lair`?7:n===`dwarven_hall`||n===`labyrinth`?8:e===`lava tube`?1:e===`mine`?2:e===`crypt`||e===`catacombs`?11:4}function Bc(e,t,n){let r=new Uint8Array(t*n);if(!qr(e,t,n))return r;for(let i=0;i<e.rooms.length;i++){if(e.rooms[i].kind!==`boss chamber`)continue;let a=0,o=0;for(let r=0;r<t*n;r++)e.cells[r]===i&&(a++,ei(e,t,n,r%t,Math.floor(r/t))>3&&o++);if(o*5<=a*2)continue;let s=a=>e.cells[a]===i&&!r[a]&&ei(e,t,n,a%t,Math.floor(a/t))<.5,c=new Uint8Array(t*n);for(let e=0;e<t*n;e++){if(c[e]||!s(e))continue;let i=[e];c[e]=1;for(let e=0;e<i.length;e++){let r=i[e],a=r%t;for(let e of[a>0?r-1:-1,a+1<t?r+1:-1,r-t,r+t])e>=0&&e<t*n&&!c[e]&&s(e)&&(c[e]=1,i.push(e))}if(i.length>=4)for(let e of i)r[e]=1}}return r}function Vc(e,t,n,r){let i=Math.ceil(r*2.5),a=new Float32Array(2*i+1),o=0;for(let e=-i;e<=i;e++)o+=a[e+i]=Math.exp(-(e*e)/(2*r*r));for(let e=0;e<a.length;e++)a[e]/=o;let s=new Float32Array(t*n),c=new Float32Array(t*n);for(let r=0;r<n;r++){let n=r*t;for(let r=0;r<t;r++){let o=0;if(r>=i&&r<t-i)for(let t=-i;t<=i;t++)o+=e[n+r+t]*a[t+i];else for(let s=-i;s<=i;s++){let c=r+s;c>=0&&c<t&&(o+=e[n+c]*a[s+i])}s[n+r]=o}}for(let e=0;e<n;e++){let r=e*t;for(let o=-i;o<=i;o++){let l=e+o;if(l<0||l>=n)continue;let u=l*t,d=a[o+i];for(let e=0;e<t;e++)c[r+e]+=s[u+e]*d}}return c}function Hc(e,t,n,r=0){let i=t+2*r,a=new Uint8Array(i*(n+2*r)),o=(e,o)=>{for(let s=Math.max(-r,o-1);s<=Math.min(n+r-1,o+1);s++)for(let n=Math.max(-r,e-1);n<=Math.min(t+r-1,e+1);n++)a[(s+r)*i+n+r]=1};for(let r=0;r<n;r++)for(let n=0;n<t;n++)e.cells[r*t+n]>=0&&o(n,r);for(let[t,n]of e.rim??[])o(t,n);return a}function Uc(e,t,n){let r=e[0],i=e[1],a=e[2]-r,o=e[3]-i,s=Math.max(0,Math.min(1,((t-r)*a+(n-i)*o)/Math.max(a*a+o*o,1e-9))),c=t-r-s*a,l=n-i-s*o;return Math.max(Math.hypot(c,l),1e-9)-e[4]<=0}var Wc=64,Gc=.1,Kc=2.6,qc=.5;function Jc(e,t,n,r,i,a){let[o,s]=[n+2*i,r+2*i],c=Array(o*s);e.forEach((e,t)=>{let a=e[4]+1,s=Math.max(-i,Math.floor(Math.min(e[0],e[2])-a)),l=Math.max(-i,Math.floor(Math.min(e[1],e[3])-a)),u=Math.min(n+i-1,Math.floor(Math.max(e[0],e[2])+a)),d=Math.min(r+i-1,Math.floor(Math.max(e[1],e[3])+a));for(let n=l;n<=d;n++)for(let r=s;r<=u;r++){if(Pa(e,r+.5,n+.5)[0]>.75)continue;let a=(n+i)*o+r+i;(c[a]??=[]).push(t)}});let l=(e,t)=>{let[n,r]=[Math.floor(e)+i,Math.floor(t)+i];return n>=0&&r>=0&&n<o&&r<s?r*o+n:-1},u=(n,r)=>{let i=l(n,r);i>=0&&t[i]&&!(c[i]??[]).some(t=>Pa(e[t],n,r)[0]<-.001)&&a(n,r)};e.forEach(([e,t,n,r,i])=>{let a=Math.hypot(n-e,r-t);if(a>1e-6){let[o,s]=[-(r-t)/a*i,(n-e)/a*i],c=Math.ceil(a/Ac);for(let i=0;i<=c;i++){let[a,l]=[e+(n-e)*i/c,t+(r-t)*i/c];u(a+o,l+s),u(a-o,l-s)}}let o=Math.ceil(2*Math.PI*i/Ac);for(let a=0;a<o;a++){let s=a*2*Math.PI/o,[c,l]=[Math.cos(s)*i,Math.sin(s)*i];u(e+c,t+l),u(n+c,r+l)}});let d=Math.round(1/Ac);for(let n=0;n+1<s;n++)for(let r=0;r+1<o;r++){let s=n*o+r;for(let[l,u,f]of[[s+1,1,0],[s+o,0,1]]){if(t[s]===t[l])continue;let[o,p]=u?[r+1-i,n-i]:[r-i,n+1-i],m=c[t[s]?s:l]??[];for(let t=0;t<=d;t++){let[n,r]=[o+f*t/d,p+u*t/d];m.some(t=>Pa(e[t],n,r)[0]<0)&&a(n,r)}}}}function Yc(e,t,n,r,i,a,o,s){let c=1.025,[l,u]=[c*c,5],d=new Float32Array(o*s).fill(l);Jc(e,t,r,i,a,(e,t)=>{let[n,r]=[(e+a)*4-.5,(t+a)*4-.5],[i,c]=[Math.max(0,Math.round(n)-u),Math.max(0,Math.round(r)-u)],[l,f]=[Math.min(o-1,Math.round(n)+u),Math.min(s-1,Math.round(r)+u)];for(let e=c;e<=f;e++){let t=(e-r)/4;for(let r=i;r<=l;r++){let i=(r-n)/4,a=i*i+t*t;a<d[e*o+r]&&(d[e*o+r]=a)}}});let f=new Float32Array(o*s);for(let e=0;e<o*s;e++)n[e]&&(f[e]=Math.max(0,Math.min(1,(Math.sqrt(d[e])-kc)/jc+.5)));return f}function Xc(e,t,n,r,i,a){let o=(e.paths??[]).filter(e=>Pa(e,i,a)[0]<=2.65),s=(i,a)=>{let[s,c]=[Math.floor(i),Math.floor(a)];if(s>=0&&c>=0&&s<t&&c<n){let n=c*t+s,i=e.cells[n];if(i>=0&&e.rooms[i].kind!==`sewer tunnel`)return!0;if(!r[n])return!1}for(let e of o)if(Uc(e,i,a))return!0;return!1},c=s(i,a),l=null,u=Kc;for(let e=0;e<Wc;e++){let[r,d]=[Math.cos(e/Wc*Math.PI*2),Math.sin(e/Wc*Math.PI*2)];for(let e=Gc;e<u;e+=Gc){if(s(i+r*e,a+d*e)===c)continue;let[f,p]=[e-Gc,e];for(let e=0;e<6;e++){let e=(f+p)/2;s(i+r*e,a+d*e)===c?f=e:p=e}let[m,h]=[i+r*p,a+d*p],g=null;for(let e of o){let t=Pa(e,m,h);Math.abs(t[0])<.02&&(!g||Math.abs(t[0])<Math.abs(g[0]))&&(g=t)}g&&p<u&&m>=qc&&h>=qc&&m<=t-qc&&h<=n-qc&&(u=p,l={x:m,y:h,dx:g[1],dy:g[2]});break}}return l}var Zc=[.958,.287];function Qc(e,t){let n=e*Zc[0]+t*Zc[1],r=Zc[0]*t-Zc[1]*e,i=n<0?-1:1;return Math.max(0,Math.min(1,Math.atan2(r*i,n*i)/Math.PI+.5))}var $c=2.2;function el(e,t,n,r,i,a){let o=new Map;for(let[e,n,r,i]of t)for(let[t,a]of[[e,n],[r,i]]){let e=`${Math.round(t*20)},${Math.round(a*20)}`,n=o.get(e);n?n.n++:o.set(e,{x:t,y:a,n:1})}let s=new Set,c=[...o.values()].filter(e=>e.n!==2).map(e=>[e.x,e.y]);for(let t of e.furniture)t.kind===`outfall`&&c.push([t.x+t.w/2,t.y+t.h/2]);for(let[e,t]of c){let[a,o]=[Math.max(0,Math.floor(e-$c)),Math.max(0,Math.floor(t-$c))],[c,l]=[Math.min(n-1,Math.floor(e+$c)),Math.min(r-1,Math.floor(t+$c))];for(let r=o;r<=l;r++)for(let o=a;o<=c;o++){let a=r*n+o;if(i[a*4]!==3||i[a*4+3]===0)continue;let c=Math.round(255*Math.max(0,1-Math.hypot(o+.5-e,r+.5-t)/$c));i[a*4+2]=Math.max(c,s.has(a)?i[a*4+2]:0),s.add(a)}}for(let e=0;e<n*r;e++)(i[e*4+3]===0||i[e*4]===3)&&(i[e*4+2]=(s.has(e)?i[e*4+2]:0)&248|a&7)}var tl=8,nl=new WeakMap;function rl(e,t){let n=e.levels[t];if(!n)return[];let r=n.furniture.filter(e=>e.kind===`lava`),i=`${e.nx}x${e.ny}:${r.map(e=>`${e.x},${e.y},${e.w},${e.h}`).join(`;`)}`,a=nl.get(n);if(a&&a.key===i)return a.pts;let{nx:o,ny:s}=e,c=[];if(r.length){let e=new Uint8Array(o*s);for(let t of r)for(let n=Math.max(0,t.y);n<Math.min(s,t.y+Math.max(1,t.h));n++)for(let r=Math.max(0,t.x);r<Math.min(o,t.x+Math.max(1,t.w));r++)e[n*o+r]=1;let t=(t,n)=>t>=0&&n>=0&&t<o&&n<s&&!e[n*o+t];for(let n=0;n*tl<s;n++)for(let r=0;r*tl<o;r++){let[i,a]=[Math.min(s,(n+1)*tl),Math.min(o,(r+1)*tl)],[l,u,d]=[0,0,0];for(let s=n*tl;s<i;s++)for(let n=r*tl;n<a;n++)e[s*o+n]&&(t(n-1,s)||t(n+1,s)||t(n,s-1)||t(n,s+1))&&(l++,u+=n,d+=s);if(!l)continue;let[f,p]=[u/l,d/l],[m,h,g]=[1/0,0,0];for(let t=n*tl;t<i;t++)for(let n=r*tl;n<a;n++){if(!e[t*o+n])continue;let r=(n-f)**2+(t-p)**2;r<m&&([m,h,g]=[r,n,t])}c.push(h+.5,g+.5)}}return nl.set(n,{key:i,pts:c}),c}function il(e,t,n,r){let i=4*(t+n),a=new Float32Array(t*n);for(let o=0;o<t*n;o++)a[o]=e[o]===r?i:0;let o=Math.SQRT2;for(let e=0;e<n;e++)for(let n=0;n<t;n++){let r=e*t+n,i=a[r];n>0&&(i=Math.min(i,a[r-1]+1)),e>0&&(i=Math.min(i,a[r-t]+1),n>0&&(i=Math.min(i,a[r-t-1]+o)),n<t-1&&(i=Math.min(i,a[r-t+1]+o))),a[r]=i}for(let e=n-1;e>=0;e--)for(let r=t-1;r>=0;r--){let i=e*t+r,s=a[i];r<t-1&&(s=Math.min(s,a[i+1]+1)),e<n-1&&(s=Math.min(s,a[i+t]+1),r<t-1&&(s=Math.min(s,a[i+t+1]+o)),r>0&&(s=Math.min(s,a[i+t-1]+o))),a[i]=s}return a}function al(e,t){let n=e.levels[t],{nx:r,ny:i}=e,a=n.paths??[],o=a.length?Dc:0,s=o*4,[c,l]=[(r+2*o)*4,(i+2*o)*4],u=new Float32Array(c*l),d=new Float32Array(c*l),f=new Float32Array(c*l),p=new Float32Array(c*l),m=new Float32Array(c*l).fill(.5),h=new Uint8Array(r*i),g=new Uint8Array(r*i),_=0;for(let e of n.furniture)if(e.kind===`sewage`||e.kind===`lava`){let t=e.kind===`lava`&&(e.w>1||e.h>1);for(let n=e.y;n<Math.min(i,e.y+(t?e.h:1));n++)for(let i=e.x;i<Math.min(r,e.x+(t?e.w:1));i++)(t?g:h)[n*r+i]=1;_=e.kind===`sewage`?1:2}let v=new Uint8Array(r*i*4),y=Bc(n,r,i),{index:b,shapes:x,caverns:S}=wo(n,r,i),C=!1;for(let t=0;t<i;t++)for(let o=0;o<r;o++){let l=t*r+o,m=n.cells[l];if(m<0)continue;let _=n.rooms[m];v[l*4]=_.shape===255?0:y[l]?12:zc(e.function,_.kind,e.theme),v[l*4+1]=b[l],v[l*4+2]=m*37&255,v[l*4+3]=255;let x=(!a.length||_.kind!==`sewer tunnel`)&&To(b[l]),S=Math.min(1,ei(n,r,i,o,t)/Fc);S>0&&(C=!0);for(let e=t*4;e<(t+1)*4;e++){let t=(e+s)*c+s;for(let e=o*4;e<(o+1)*4;e++)x&&(u[t+e]=1),d[t+e]=h[l],f[t+e]=g[l],p[t+e]=S}}if(a.length){let t=Hc(n,r,i,o),f=r+2*o,p=new Float32Array(c*l),h=new Float32Array(c*l).fill(1/0);for(let[e,n,r,i,s]of a){let a=r-e,u=i-n,d=Math.max(a*a+u*u,1e-9),g=s*s,_=Qc(a,u),v=Math.max(0,Math.floor((Math.min(e,r)-s+o)*4)),y=Math.max(0,Math.floor((Math.min(n,i)-s+o)*4)),b=Math.min(c-1,Math.ceil((Math.max(e,r)+s+o)*4)),x=Math.min(l-1,Math.ceil((Math.max(n,i)+s+o)*4));for(let r=y;r<=x;r++){let i=(r+.5)/4-o,s=(Math.floor(i)+o)*f+o;for(let l=v;l<=b;l++){let f=(l+.5)/4-o;if(!t[s+Math.floor(f)])continue;let v=Math.max(0,Math.min(1,((f-e)*a+(i-n)*u)/d)),y=f-e-v*a,b=i-n-v*u,x=y*y+b*b;x>g||(p[r*c+l]=1,x<h[r*c+l]&&(h[r*c+l]=x,m[r*c+l]=_))}}}_=1,d.set(Yc(a,t,p,r,i,o,c,l));for(let e=0;e<c*l;e++)p[e]&&(u[e]=1);let g=Ia(n,r,i);for(let e=0;g.size&&e<r*i;e++){if(!g.has(n.cells[e]))continue;let[t,i]=[e%r,Math.floor(e/r)],o=a.filter(e=>Pa(e,t+.5,i+.5)[0]<Na+.75);if(!o.length)continue;let l=Math.max(...[0,1,2,3].map(e=>Math.min(...o.map(n=>Pa(n,t+(e&1),i+(e>>1))[0])))),d=Math.max(.15,Math.min(Na,l-.6)),[f,m]=[0,0];for(let e=i*4;e<(i+1)*4;e++)for(let n=t*4;n<(t+1)*4;n++){let t=(e+s)*c+s+n;p[t]?f++:o.some(t=>Pa(t,(n+.5)/4,(e+.5)/4)[0]<d)?u[t]=0:m++}f>m&&([v[e*4],v[e*4+2]]=[3,0])}for(let e of n.doors){let t=e.kind===`secret`?null:La(n,e,r,i)?.threshold;if(!t)continue;let[a,s]=[t[0][0]-t[1][0],t[0][1]-t[1][1]],[d,f]=[t[2][0]-t[1][0],t[2][1]-t[1][1]],[p,m]=[a*a+s*s,d*d+f*f],h=e=>Math.floor((e+o)*4),[g,_]=[t.map(e=>e[0]),t.map(e=>e[1])];for(let e=Math.max(0,h(Math.min(..._)));e<=Math.min(l-1,h(Math.max(..._)));e++)for(let n=Math.max(0,h(Math.min(...g)));n<=Math.min(c-1,h(Math.max(...g)));n++){let[r,i]=[(n+.5)/4-o-t[1][0],(e+.5)/4-o-t[1][1]],[l,h]=[(r*a+i*s)/p,(r*d+i*f)/m];l>=0&&l<=1&&h>=0&&h<=1&&(u[e*c+n]=1)}}el(n,a,r,i,v,e.stone??0)}let w=Lc.has(e.function)?u:Vc(u,c,l,(n.natural?.42:a.length?.22:.14)*4),T=d;if(_===1&&(T=Vc(d,c,l,1.2)),_===2){if(T=Vc(d,c,l,2.4).map(e=>Math.min(1,e*1.7)),g.includes(1)){let e=Vc(f,c,l,1.2);T=T.map((t,n)=>Math.max(t,e[n]))}let e=new Uint8Array(c*l);for(let t=0;t<c*l;t++)e[t]=+(d[t]>0||f[t]>0);let t=il(e,c,l,1),n=il(e,c,l,0),r=new Float32Array(c*l);for(let i=0;i<c*l;i++)r[i]=(e[i]?t[i]-.5:.5-n[i])/4;let i=Vc(r,c,l,1);for(let e=0;e<c*l;e++)m[e]=.5+Math.max(-4,Math.min(4,i[e]))/8}let E=C?Vc(p,c,l,1.2):p,D=o?Oc:0,O=(o-D)*4,[k,A]=[c-2*O,l-2*O],j=new Uint8Array(k*A*4);for(let e=0;e<A;e++)for(let t=0;t<k;t++){let n=(e+O)*c+t+O,r=(e*k+t)*4;j[r]=w[n]*255+.5|0,j[r+1]=T[n]*255+.5|0,j[r+2]=E[n]*255+.5|0,j[r+3]=m[n]*255+.5|0}for(let e=0;e<r*i;e++)v[e*4+1]=b[e];let M=Math.max(1,x.length),N=new Uint8Array(M*2*4);x.forEach(({box:t,shape:r,room:i},a)=>{N.set([t[0],t[1],t[2],t[3]],a*4),N.set([r,zc(e.function,n.rooms[i].kind,e.theme),i*37&255,255],(M+a)*4)});let P=null,[F,ee]=[r*4,i*4],te=sl(e,t);if((S||te)&&(P=new Uint8Array(F*ee*4)),P&&te)for(let e=0;e<F*ee;e++)P[e*4+1]=te[e]*255+.5|0;if(P&&S){let e=new Float32Array(F*ee);for(let t=0;t<i;t++)for(let a=0;a<r;a++){let o=t*r+a;if(n.cells[o]<0)continue;let s=(e,t)=>e>=0&&t>=0&&e<r&&t<i&&b[t*r+e]===255;if(b[o]===255||s(a-1,t)||s(a+1,t)||s(a,t-1)||s(a,t+1))for(let n=t*4;n<(t+1)*4;n++)e.fill(1,n*F+a*4,n*F+(a+1)*4)}let t=Vc(e,F,ee,1.68);for(let e=0;e<F*ee;e++)P[e*4]=t[e]*255+.5|0}let I=nc(w,c,l,4,o,r,i,(e,t)=>n.cells[t*r+e]>=0&&!To(b[t*r+e]));return{w:k,h:A,pad:D,data:j,cells:v,liquidKind:_,shapes:N,shapeCount:x.length,cave:P,caverns:S,mat:!!te,terrain:ll(e,t),dist:I,lift:cl(e,t)}}var ol=new Set([`fungus`,`toadstool`,`mushroom`]);function sl(e,t){let n=e.levels[t],{nx:r,ny:i}=e,a=n.furniture.filter(e=>e.kind===`mycelium`);if(!a.length)return null;let o=new Uint8Array(r*i),s=e=>{for(let t=Math.max(0,e.y);t<Math.min(i,e.y+e.h);t++)for(let n=Math.max(0,e.x);n<Math.min(r,e.x+e.w);n++)o[t*r+n]=1};a.forEach(s);let c=(e,t)=>e>=0&&t>=0&&e<r&&t<i&&o[t*r+e]===1;for(let e of n.furniture){if(!ol.has(e.kind))continue;let t=!1;for(let n=e.y-1;n<=e.y+e.h&&!t;n++)for(let r=e.x-1;r<=e.x+e.w&&!t;r++)t=c(r,n);t&&s(e)}let l=o.slice();for(let e=0;e<i;e++)for(let t=0;t<r;t++)if(!(n.cells[e*r+t]>=0))for(let i=e-1;i<=e+1&&!l[e*r+t];i++)for(let a=t-1;a<=t+1;a++)c(a,i)&&n.cells[i*r+a]>=0&&(l[e*r+t]=1);let[u,d]=[r*4,i*4],f=new Float32Array(u*d);for(let e=0;e<i;e++)for(let t=0;t<r;t++)if(l[e*r+t])for(let n=e*4;n<(e+1)*4;n++)f.fill(1,n*u+t*4,n*u+(t+1)*4);return Vc(f,u,d,2).map(e=>Math.min(1,e*1.25))}function cl(e,t){let n=e.levels[t],{nx:r,ny:i}=e;if(n.paths?.length)return null;let a=qr(n,r,i);if(!a)return null;let{v:o,h:s}=$r(a,n),c=new Uint8Array(r*i);for(let e of n.furniture)if(e.kind===`rubble_slope`)for(let t=e.y;t<Math.min(i,e.y+e.h);t++)for(let n=e.x;n<Math.min(r,e.x+e.w);n++)c[t*r+n]=1;let l=e=>a.ramp[e]&&c[e]===1,u=[];for(let e=0;e<i;e++)for(let t=0;t<=r;t++)o[e*(r+1)+t]&&u.push([t,e,1,o[e*(r+1)+t],a.ft[e*r+t-1]]);for(let e=0;e<=i;e++)for(let t=0;t<r;t++)s[e*r+t]&&u.push([t,e,0,s[e*r+t],a.ft[(e-1)*r+t]]);let d=Lc.has(e.function),f=d?8:4,[p,m]=[r*f,i*f];if(!u.length&&!a.ramp.some(e=>e))return null;let h=new Float32Array(p*m).fill(1/0),g=new Float32Array(p*m),_=new Float32Array(p*m);for(let[e,t,o,s,c]of u){let[l,u]=[e-Mc,t-Mc],[v,y]=o?[e+Mc,t+1+Mc]:[e+1+Mc,t+Mc];for(let b=Math.max(0,Math.floor(u*f));b<Math.min(m,Math.ceil(y*f));b++)for(let u=Math.max(0,Math.floor(l*f));u<Math.min(p,Math.ceil(v*f));u++){let[l,m]=[(u+.5)/f,(b+.5)/f],[v,y,x]=o?[l-e,m,t]:[m-t,l,e],S=Math.max(0,x-y,y-x-1),C=d?Math.max(Math.abs(v),S):Math.hypot(v,S),w=C+.001*S,T=b*p+u;if(C>=Mc||w>=h[T])continue;h[T]=w;let E=Math.min(i-1,Math.floor(m))*r+Math.min(r-1,Math.floor(l)),D=v>0==s>0;n.cells[E]>=0&&!a.ramp[E]&&(a.ft[E]>=Math.max(c,c+s)?D=!0:a.ft[E]<=Math.min(c,c+s)&&(D=!1)),g[T]=D?C:-C,_[T]=Math.abs(s)}}let v=new Int8Array(r*i),y=[];for(let e=0;e<r*i;e++){let t=(Math.floor(e/r)*f+(f>>1))*p+e%r*f+(f>>1);h[t]<1/0&&(v[e]=g[t]>0?1:-1,y.push(e))}for(let e of[!0,!1]){let t=e?y:Array.from(v.keys()).filter(e=>v[e]);for(let o=0;o<t.length;o++){let s=t[o],[c,l]=[s%r,Math.floor(s/r)];for(let o of[c>0?s-1:-1,c+1<r?s+1:-1,l>0?s-r:-1,l+1<i?s+r:-1])o<0||v[o]||(e?n.cells[s]>=0&&n.cells[o]>=0&&a.ft[o]===a.ft[s]:n.cells[o]<0)&&(v[o]=v[s],t.push(o))}}for(let e=0;e<p*m;e++)h[e]===1/0&&(g[e]=(v[Math.floor(Math.floor(e/p)/f)*r+Math.floor(e%p/f)]||-1)*Mc);let b=new Float32Array(p*m).fill(1);for(let e=0;e<i;e++)for(let t=0;t<r;t++)if(a.ramp[e*r+t])for(let n=Math.max(0,Math.floor((e-Pc)*f));n<Math.min(m,Math.ceil((e+1+Pc)*f));n++)for(let r=Math.max(0,Math.floor((t-Pc)*f));r<Math.min(p,Math.ceil((t+1+Pc)*f));r++){let[i,a]=[(r+.5)/f,(n+.5)/f],o=Math.hypot(Math.max(0,t-i,i-t-1),Math.max(0,e-a,a-e-1)),s=n*p+r;b[s]=Math.min(b[s],Math.min(1,o/Pc))}let x=(e,t,o)=>{let s=[];for(let[c,l]of[[-1,0],[1,0],[0,-1],[0,1]]){let[u,d]=[e+c,t+l];if(u<0||d<0||u>=r||d>=i)continue;let f=d*r+u;if(n.cells[f]<0||a.ramp[f]||a.ft[f]===a.ft[o])continue;let[p,m]=[c>0?e+1:e,l>0?t+1:t];s.push([p,m,c?p:p+1,l?m:m+1,a.ft[f]])}return s},S=[];for(let e=0;e<r*i;e++)if(l(e))for(let t of x(e%r,Math.floor(e/r),e))S.push([...t,a.ft[e]]);let C=new Float32Array(p*m).fill(-1),w=new Uint8Array(p*m),T=new Uint8Array(p*m),E=new Uint8Array(r*i),D=new Uint8Array(r*i);for(let e=0;e<r*i;e++){if(!a.ramp[e]||D[e])continue;let t=[e];D[e]=1;let[o,s,c,l]=[0,0,1/0,-1/0];for(let e=0;e<t.length;e++){let u=t[e],[d,f]=[u%r,Math.floor(u/r)];for(let[e,p]of[[-1,0],[1,0],[0,-1],[0,1]]){let[m,h]=[d+e,f+p];if(m<0||h<0||m>=r||h>=i)continue;let g=h*r+m;if(n.cells[g]<0)continue;if(a.ramp[g]){D[g]||(D[g]=1,t.push(g));continue}let _=Math.sign(a.ft[g]-a.ft[u]);[o,s]=[o+_*e,s+_*p],_<0&&(c=Math.min(c,a.ft[g])),_>0&&(l=Math.max(l,a.ft[g]))}}let u=(Math.round(Math.atan2(s,o)/(Math.PI/4))+8)%8,d=c<1/0&&l>-1/0?l-c:c<1/0||l>-1/0?2*Math.abs(a.ft[e]-(c<1/0?c:l)):0,f=Math.min(248,Math.round(d/Fc*255/8)*8)+u;for(let e of t)E[e]=f}if(S.length){let e=(e,t,n)=>Math.hypot(e-Math.min(Math.max(e,n[0]),n[2]),t-Math.min(Math.max(t,n[1]),n[3]));for(let t=0;t<i;t++)for(let n=0;n<r;n++){if(!l(t*r+n))continue;let i=S.filter(e=>e[0]>=n-3&&e[2]<=n+4&&e[1]>=t-3&&e[3]<=t+4);for(let a=Math.max(0,t*f-1);a<Math.min(m,(t+1)*f+1);a++)for(let o=Math.max(0,n*f-1);o<Math.min(p,(n+1)*f+1);o++){let[s,c]=[(o+.5)/f,(a+.5)/f],[l,u]=[1/0,1/0];for(let t of i){let n=e(s,c,t);t[4]<t[5]&&(l=Math.min(l,n)),t[4]>t[5]&&(u=Math.min(u,n))}if(l===1/0&&u===1/0)continue;let d=a*p+o,m=o>=n*f&&o<(n+1)*f&&a>=t*f&&a<(t+1)*f;(m||!T[d])&&(m&&(T[d]=1),C[d]=u===1/0?1:l===1/0?0:l/(l+u),m&&(w[d]=E[t*r+n]))}}}let[O,k]=[g,_];if(!d){let e=.36*f;[O,k]=[Vc(g,p,m,e),Vc(_,p,m,e)]}let A=new Uint8Array(p*m*4);for(let e=0;e<p*m;e++)A[e*4]=Math.max(1,Math.min(255,Math.round(128+O[e]*Nc))),A[e*4+1]=Math.min(255,Math.round(k[e]/Fc*255)),A[e*4+2]=Math.round(b[e]*255),C[e]>=0&&(A[e*4+3]=1+Math.round(C[e]*254)),T[e]&&(A[e*4+1]=w[e]);return{data:A,res:f}}function ll(e,t){let n=e.levels[t],{nx:r,ny:i}=e,a=n.furniture.filter(e=>Ic[e.kind]!==void 0);if(!a.length)return null;let o=new Uint8Array(r*i*4);for(let e of a){let t=Ic[e.kind];for(let n=Math.max(0,e.y);n<Math.min(i,e.y+e.h);n++)for(let i=Math.max(0,e.x);i<Math.min(r,e.x+e.w);i++)o[(n*r+i)*4+t]=1,t===1&&(o[(n*r+i)*4]=1)}let s=o.slice();for(let e=0;e<i;e++)for(let t=0;t<r;t++)if(!(n.cells[e*r+t]>=0)){for(let a=Math.max(0,e-1);a<=Math.min(i-1,e+1);a++)for(let i=Math.max(0,t-1);i<=Math.min(r-1,t+1);i++)if(!(n.cells[a*r+i]<0))for(let n=0;n<4;n++)s[(e*r+t)*4+n]|=o[(a*r+i)*4+n]}let[c,l]=[r*4,i*4],u=new Uint8Array(c*l*4);for(let e=0;e<4;e++){if(!a.some(t=>Ic[t.kind]===e||e===0&&t.kind===`water_deep`))continue;let t=new Float32Array(c*l);for(let n=0;n<i;n++)for(let i=0;i<r;i++)if(s[(n*r+i)*4+e])for(let e=n*4;e<(n+1)*4;e++)t.fill(1,e*c+i*4,e*c+(i+1)*4);let n=Vc(t,c,l,(e===2?.24:.3)*4);for(let t=0;t<c*l;t++)u[t*4+e]=n[t]*255+.5|0}return u}function ul(e,t){let n=qs(),[r,i]=[Math.floor(e),Math.floor(t)],[a,o]=[e-r,t-i];a=a*a*(3-2*a),o=o*o*(3-2*o);let s=(e,t)=>n[((t&511)*512+(e&511))*4];return((s(r,i)*(1-a)+s(r+1,i)*a)*(1-o)+(s(r,i+1)*(1-a)+s(r+1,i+1)*a)*o)/255}var dl=(e,t)=>.55*ul(e,t)+.3*ul(e*2.13+7.1,t*2.13+7.1)+.15*ul(e*4.37+3.3,t*4.37+3.3);function fl(e,t,n,r){let{w:i,h:a,pad:o,data:s}=e,c=(e,t)=>{let n=Math.max(0,Math.min(i-1,(e+o)*4-.5)),r=Math.max(0,Math.min(a-1,(t+o)*4-.5)),[c,l]=[Math.floor(n),Math.floor(r)],[u,d]=[n-c,r-l],[f,p]=[Math.min(i-1,c+1)-c,(Math.min(a-1,l+1)-l)*i],m=(l*i+c)*4;return((s[m]*(1-u)+s[m+f*4]*u)*(1-d)+(s[m+p*4]*(1-u)+s[m+(p+f)*4]*u)*d)/255},l=.25,u=(e,t)=>{let[n,i]=[(c(e+l,t)-c(e-l,t))/(2*l),(c(e,t+l)-c(e,t-l))/(2*l)],a=(c(e,t)-.5)/Math.max(Math.hypot(n,i),.35);return r?a+r*((dl(e*.8+3,t*.8+3)-.5)*.75+(ul(e*3.7,t*3.7)-.5)*.25+(ul(e*9,t*9)-.5)*.08):a},d=new Uint8Array(t*n);for(let r=0;r<t*n;r++)d[r]=e.cells[r*4+1];return Object.assign(u,{shaped:d})}var pl=24,ml=.25,hl=.3;function gl(e,t,n){let[r,i]=[e(t-hl,n)-e(t+hl,n),e(t,n-hl)-e(t,n+hl)],a=Math.max(Math.hypot(r,i),1e-9);return[r/a,i/a]}function _l(e,t,n,r,i,a){let o=e(t,n),s=[],c=r;for(let r=0;r<pl;r++){let[a,l]=[Math.cos(r/pl*Math.PI*2),Math.sin(r/pl*Math.PI*2)],u=o;for(let r=ml;r<=c+ml/2;r+=ml){let d=e(t+a*r,n+l*r);if(d>=0!=o>=0){let e=r-ml+ml*u/(u-d);s.push({t:e,x:t+a*e,y:n+l*e,ux:a,uy:l}),c=Math.min(c,e+i);break}u=d}}s.sort((e,t)=>e.t-t.t);let l=null,u=2;for(let e of s){if(e.t>s[0].t+i)break;let t=a(e.x,e.y,e.ux,e.uy);if(t<u&&([l,u]=[e,t]),!t)break}if(!l)return null;let{x:d,y:f}=l,[p,m,h]=[d,f,Math.abs(e(d,f))];for(let t=0;t<3&&h<=hl;t++){let t=e(p,m),[n,r]=gl(e,p,m);p+=n*t,m+=r*t;let i=Math.abs(e(p,m));i<h&&([d,f,h]=[p,m,i])}let[g,_]=gl(e,d,f);return{x:d,y:f,dx:g,dy:_}}function vl(e){let t=e.levels[e.entry_level]??e.levels[0];if(!t)return null;let[n,r,i,a]=[1/0,-1/0,1/0,-1/0];for(let o=0;o<t.cells.length;o++){if(t.cells[o]<0)continue;let[s,c]=[o%e.nx,Math.floor(o/e.nx)];[n,r,i,a]=[Math.min(n,s),Math.max(r,s),Math.min(i,c),Math.max(a,c)]}return n>r?null:{cx:(n+r+1)/2,cy:(i+a+1)/2,r:(r-n+1+(a-i+1))/4}}var yl=16050380,bl=11109199,xl=1182986,[Sl,Cl]=[.58,.24],wl=.3,Tl=15918792,El=.09,Q=e=>`${e[0]},${e[1]}`,Dl=(e,t)=>Math.abs(e[0]-t[0])<=1&&Math.abs(e[1]-t[1])<=1;function Ol(e){let t=[];for(let n of e?.furniture??[]){if(n.kind!==`winder`)continue;let e=[n.x,n.y],r=t[t.length-1];r&&Dl(r[r.length-1],e)?r.push(e):t.push([e])}return t}function kl(e,t){let n=t=>new Set((e.levels[t]?.furniture??[]).filter(e=>e.kind===`winder`).map(e=>`${e.x},${e.y}`)),[r,i]=[n(t+1),n(t-1)],a=new Set,o=new Set;for(let n of Ol(e.levels[t])){let[e,t]=[n[0],n[n.length-1]];n.length>=2&&r.has(Q(t))&&a.add(Q(t)),i.has(Q(e))&&o.add(Q(e))}return{up:a,down:o}}var Al=.92,jl=.34,[Ml,Nl]=[xe/64,M/64];function Pl(e){let t=new Map;for(let n of e.levels)for(let e of n.furniture)(e.kind===`winder`||e.kind===`stair_well`)&&t.set(`${e.x},${e.y}`,[e.x,e.y]);let n=new Map,r=vl(e),i=new Set;for(let[e,a]of t){if(i.has(e))continue;let o=[],s=[a];for(i.add(e);s.length;){let e=s.pop();o.push(e);for(let n=-1;n<=1;n++)for(let r=-1;r<=1;r++){let a=`${e[0]+r},${e[1]+n}`,o=t.get(a);o&&!i.has(a)&&(i.add(a),s.push(o))}}let c=o.map(e=>[e[0]+.5,e[1]+.5]),l=null;if(r&&c.every(([e,t])=>Math.hypot(e-r.cx,t-r.cy)>=r.r-1-1e-6&&Math.hypot(e-r.cx,t-r.cy)<=r.r+.75)?l=r:c.length>=3&&(l=Fl(c)),l??=r,l)for(let e of o)n.set(Q(e),l)}return n}function Fl(e){let[t,n]=[e.reduce((e,t)=>e+t[0],0)/e.length,e.reduce((e,t)=>e+t[1],0)/e.length],[r,i,a,o,s,c,l]=[0,0,0,0,0,0,0];for(let[u,d]of e){let[e,f]=[u-t,d-n];[r,i,a]=[r+e*e,i+f*f,a+e*f],[o,s,c,l]=[o+e*e*e,s+f*f*f,c+e*f*f,l+f*e*e]}let u=r*i-a*a;if(Math.abs(u)<1e-9)return null;let[d,f]=[.5*(o+c),.5*(s+l)],[p,m]=[Math.round(((d*i-f*a)/u+t)*2)/2,Math.round(((f*r-d*a)/u+n)*2)/2],h=Math.max(...e.map(e=>Math.hypot(e[0]-p,e[1]-m)));return{cx:p,cy:m,r:Math.ceil(h*2-1e-6)/2}}function Il(e,t,n,r){let i=[];for(let[n,r]of e){let e=Math.atan2(r+.5-t.cy,n+.5-t.cx),a=i[i.length-1];i.push(a===void 0?e:a+Math.atan2(Math.sin(e-a),Math.cos(e-a)))}let a=Ll(t),o=e.length,[s,c]=[i[0]-a,i[o-1]+a];if(o<2)return{th:i,lo:s,hi:c,cuts:[]};let l=o===2&&n&&r?0:a,[u,d]=[n?i[0]+l:s,r?i[o-1]-l:c];if(d-u<.001)return{th:i,lo:s,hi:c,cuts:[]};let f=Math.max(2,Math.round((d-u)*(t.r-Al/2)/jl));return{th:i,lo:s,hi:c,cuts:Array.from({length:f+1},(e,t)=>u+(d-u)*t/f)}}var Ll=e=>.5/Math.max(1,e.r-Al/2),$=(e,t,n)=>[e.cx+t*Math.cos(n),e.cy+t*Math.sin(n)];function Rl(e,t,n,r,i){let a=Math.max(2,Math.ceil(Math.abs(i-r)/.05)),o=[];for(let t=0;t<=a;t++)o.push(...$(e,n,r+(i-r)*t/a));for(let n=a;n>=0;n--)o.push(...$(e,t,r+(i-r)*n/a));return o}function zl(e,t,n,r,i){let a=Math.max(2,Math.ceil(Math.abs(i-r)/.05)),o=$(t,n,r);e.moveTo(o[0],o[1]);for(let o=1;o<=a;o++){let s=$(t,n,r+(i-r)*o/a);e.lineTo(s[0],s[1])}}function Bl(e,t,n,r,i){let a=Math.sign(i-r)||1,o=$(t,n,i),s=i-a*.12/n,[c,l]=[-Math.sin(s)*a,Math.cos(s)*a],[u,d]=[o[0]-c*.25,o[1]-l*.25];for(let[a,s,f]of[[.16,L,.7],[El,Tl,1]])zl(e,t,n,r,i),e.moveTo(u-l*.18,d+c*.18).lineTo(o[0],o[1]).lineTo(u+l*.18,d-c*.18),e.stroke({width:a,color:s,alpha:f,cap:`round`,join:`round`})}function Vl(e,t,n,r,i,a,o=.04){let[s,c]=[t.r-Al,t.r],l=Math.PI*2,u=!1;for(let i of[!0,!1]){let[a,o]=i?[t.cx,t.cy]:[t.cy,t.cx];for(let t=Math.ceil(a-c);t<=a+c;t++){let d=t-a;if(Math.abs(d)>c-.001)continue;let f=[];for(let e of[s,c])e>Math.abs(d)&&f.push(Math.sqrt(e*e-d*d),-Math.sqrt(e*e-d*d));for(let e of[n,r]){let[t,n]=i?[Math.sin(e),Math.cos(e)]:[Math.cos(e),Math.sin(e)];Math.abs(n)>1e-6&&d/n>0&&f.push(d/n*t)}f.sort((e,t)=>e-t);for(let a=0;a+1<f.length;a++){let[p,m]=[f[a],f[a+1]];if(m-p<.001)continue;let h=(p+m)/2,g=Math.hypot(d,h);g<s||g>c||(((i?Math.atan2(h,d):Math.atan2(d,h))-n)%l+l)%l>r-n||(i?e.moveTo(t,o+p).lineTo(t,o+m):e.moveTo(o+p,t).lineTo(o+m,t),u=!0)}}}u&&e.stroke({width:o,color:i,alpha:a})}function Hl(e,t,n){let r=e.rooms[e.cells[n[0][1]*t+n[0][0]]],i=r?cs(r.kind,e.z,e.natural):-1;return i<0?10327948:i}function Ul(e){let t=-Math.SQRT1_2;return[t*(e.axis[0]+e.axis[1]),t*(e.across[0]+e.across[1])]}function Wl(e,t){let n=(n,r)=>{let[i,a]=[xl>>n&255,Math.min(255,(e>>n&255)*.47*r)];return Math.round(i+(a-i)*t)};return n(16,1.06)<<16|n(8,.9)<<8|n(0,.72)}function Gl(e,t,n,r,i,a,o=-1/0,s=1/0){let[c,l]=[t.r-Al,t.r],u=n.cuts.length-1,d=t.r-Al/2;for(let r=0;r<u;r++){let[a,d]=[Math.max(o,n.cuts[r]),Math.min(s,n.cuts[r+1])];if(d-a<=1e-6)continue;let f=.96+.08*Y(r,t.cx+t.r,t.cy);e.poly(Rl(t,c,l,a,d)).fill(z(i((r+.5)/u),f))}let f=n.cuts.slice(1,u).filter(e=>e>o+1e-6&&e<s-1e-6);if(!f.length)return;let p=e=>-Math.sin(e)*r[0]+Math.cos(e)*r[1],m=(n,r,i)=>{for(let r of f){let i=n(p(r))/d,[a,u]=[Math.max(o,Math.min(r,r+i)),Math.min(s,Math.max(r,r+i))];e.poly([...$(t,c,a),...$(t,l,a),...$(t,l,u),...$(t,c,u)])}e.fill({color:r,alpha:i})};m(e=>-.035-.09*Math.max(0,e),0,.13),m(e=>.03+.025*Math.max(0,-e),yl,.22*a);for(let n of f)e.moveTo(...$(t,c,n)).lineTo(...$(t,l,n));e.stroke({width:.02,color:0,alpha:.16})}function Kl(e,t,n,r,i,a,o,s,c,l){let u=Math.max(2,Math.ceil((o-a)/.05)),[d,f]=[[],[]];for(let e=0;e<=u;e++){let l=a+(o-a)*e/u,p=Math.max(0,-i*(Math.cos(l)*n[0]+Math.sin(l)*n[1]));d.push(...$(t,r,l)),f.unshift(...$(t,r+i*(s+(c-s)*p),l))}e.poly([...d,...f]).fill({color:0,alpha:l})}function ql(e,t,n,r,i=!1){if(r-n<=.001)return;let a=t.r-Al+.035;for(let[o,s]of[[.085,L],[.045,bl]])i&&e.moveTo(...$(t,t.r,n)).lineTo(...$(t,a,n)),zl(e,t,a,n,r),e.stroke({width:o,color:s,cap:`round`,join:`round`});for(let i of[n,r])e.circle(...$(t,a,i),.055);e.fill(bl).stroke({width:Nl,color:L})}function Jl(e,t,n){let r=t.levels[n];if(!r)return;let i=r.furniture.filter(e=>e.kind===`stair_well`).map(e=>[e.x,e.y]),a=Ol(r);if(!a.length&&!i.length)return;let o=Pl(t),{up:s,down:c}=kl(t,n),l=Ul(t);if(i.length){let a=new Set(i.map(Q)),s=kl(t,n-1);for(let i of Ol(t.levels[n-1])){let c=i.map((e,t)=>a.has(Q(e))?t:-1).filter(e=>e>=0),u=o.get(Q(i[0]));if(!c.length||!u)continue;for(let e of c)a.delete(Q(i[e]));let d=i.length,f=d>=2&&s.up.has(Q(i[d-1])),p=Il(i,u,s.down.has(Q(i[0])),f),m=Ll(u),h=Math.min(...c.map(e=>p.th[e]))-m,g=f&&p.cuts.length?p.cuts[p.cuts.length-1]:Math.max(...c.map(e=>p.th[e]))+m,_=Rl(u,u.r-Al,u.r,h,g);e.poly(_).stroke({width:Ml+.14,color:z(Hl(r,t.nx,i),1.22),join:`miter`}),e.poly(_).fill(xl);let[v,y]=[p.cuts[0]??h,p.cuts[p.cuts.length-1]??g],b=(h-v)/Math.max(1e-6,y-v),x=Hl(t.levels[n-1],t.nx,i);Gl(e,u,p,l,e=>Wl(x,Math.max(0,(e-b)/(1-b))),.6,h,g),Kl(e,u,l,u.r-Al,1,h,g,.09,.36,.34),Kl(e,u,l,u.r,-1,h,g,.06,.36,.34),Vl(e,u,h,g,yl,Cl),e.poly(_).stroke({width:Ml*1.4,color:L,join:`miter`}),ql(e,u,h,g,!0)}for(let t of a){let[n,r]=t.split(`,`).map(Number);e.rect(n,r,1,1).fill(xl).stroke({width:Ml,color:L,alpha:.7})}}for(let n of a){let a=o.get(Q(n[0]));if(!a)continue;let u=n.length,d=c.has(Q(n[0])),f=u>=2&&s.has(Q(n[u-1])),p=Il(n,a,d,f),m=Ll(a),h=a.r-Al/2,g=a.r-Al+.38;if(p.cuts.length){let[i,o]=[p.cuts[0],p.cuts[p.cuts.length-1]],[s,c]=[a.r-Al,a.r];Kl(e,a,l,s,-1,i,o,.08,.26,.2);let u=Hl(r,t.nx,n);Gl(e,a,p,l,e=>z(u,.84+.28*e),1),Kl(e,a,l,c,-1,i,o,.1,.34,.16),Vl(e,a,i,o,yl,wl,.12),Vl(e,a,i,o,0,Sl,.05),e.moveTo(...$(a,c,i)).lineTo(...$(a,s,i)),zl(e,a,s,i,o),e.lineTo(...$(a,c,o)).stroke({width:Ml,color:L,join:`miter`}),ql(e,a,d?i:i+Math.min(.5/h,(o-i)*.25),o);let f=Math.min((o-i)*.6,2.4/h),m=(i+o)/2;Bl(e,a,g,m-f/2,m+f/2)}d&&Bl(e,a,g,p.th[0]+m*(u===2&&f?-.3:.35),p.th[0]-m*(i.length?2:u===2&&f?1.45:.8))}}var Yl=`lamp room`,Xl=13625066,Zl=16773828,Ql=3420203,$l=13146684,eu=16766554;function tu(e,t){let n=t.rooms.findIndex(e=>e.kind===Yl);if(n<0)return null;let[r,i,a,o]=[1/0,-1/0,1/0,-1/0];for(let s=0;s<t.cells.length;s++){if(t.cells[s]!==n)continue;let[c,l]=[s%e.nx,Math.floor(s/e.nx)];[r,i,a,o]=[Math.min(r,c),Math.max(i,c),Math.min(a,l),Math.max(o,l)]}return r>i?null:{ri:n,cx:(r+i+1)/2,cy:(a+o+1)/2,r:Math.min(i-r+1,o-a+1)/2}}function nu(e,t){let n=e.outlines?.length===1?e.outlines[0]:null;if(n&&n.length>=8){let e=n.reduce((e,t)=>e+t[0],0)/n.length,t=n.reduce((e,t)=>e+t[1],0)/n.length;return{cx:e,cy:t,r:n.reduce((n,r)=>n+Math.hypot(r[0]-e,r[1]-t),0)/n.length}}let[r,i,a,o]=[1/0,-1/0,1/0,-1/0];for(let n=0;n<t.cells.length;n++){if(t.cells[n]<0)continue;let[s,c]=[n%e.nx,Math.floor(n/e.nx)];[r,i,a,o]=[Math.min(r,s),Math.max(i,s),Math.min(a,c),Math.max(o,c)]}return r>i?null:{cx:(r+i+1)/2,cy:(a+o+1)/2,r:(i-r+1+(o-a+1))/4}}var ru=e=>!!e?.rooms.some(e=>e.kind===Yl);function iu(e,t,n){let r=t.levels[n],i=r&&tu(t,r);if(!i)return;let{cx:a,cy:o,r:s}=i,c=(nu(t,r)?.r??s+2)-.3;for(let t=0;t<8;t++){let n=t/8*Math.PI*2+Math.PI/8,r=.16;e.poly([a+Math.cos(n-r)*.4,o+Math.sin(n-r)*.4,a+Math.cos(n-r*.55)*c,o+Math.sin(n-r*.55)*c,a+Math.cos(n+r*.55)*c,o+Math.sin(n+r*.55)*c,a+Math.cos(n+r)*.4,o+Math.sin(n+r)*.4]).fill({color:eu,alpha:.22})}for(let t=0;t<4;t++)e.circle(a,o,s*(.95-t*.18)).fill({color:eu,alpha:.14})}function au(e,t,n,r){let i=t.levels[n],a=i&&tu(t,i);if(!a)return;let{ri:o,cx:s,cy:c,r:l}=a,u=nu(t,i);if(u){let t=u.r;e.circle(u.cx,u.cy,t).stroke({width:.3,color:9275259}),e.circle(u.cx,u.cy,t-.13).stroke({width:.04,color:L,alpha:.6}),e.circle(u.cx,u.cy,t).stroke({width:.1,color:L}),e.circle(u.cx,u.cy,t).stroke({width:.05,color:6051408});let n=Math.max(12,Math.round(Math.PI*2*t/.8));for(let r=0;r<n;r++){let i=r/n*Math.PI*2;e.circle(u.cx+Math.cos(i)*t,u.cy+Math.sin(i)*t,.065).fill(Ql).stroke({width:.025,color:L})}}let d=[];for(let e of r??[]){if(e.rooms[0]!==o&&e.rooms[1]!==o)continue;let[t,n]=[Math.atan2(e.a[1]-c,e.a[0]-s),Math.atan2(e.b[1]-c,e.b[0]-s)],[r,i]=t<n?[t,n]:[n,t];i-r>Math.PI&&([r,i]=[i,r+Math.PI*2]),d.push([r-.04,i+.04])}let f=e=>d.some(([t,n])=>[e,e+Math.PI*2,e-Math.PI*2].some(e=>e>=t&&e<=n)),[p,m]=[l-.13,l+.13];for(let t=0;t<12;t++){let n=t/12*Math.PI*2,r=(t+1)/12*Math.PI*2,i=Array.from({length:7},(e,t)=>n+(r-n)*t/6).filter(e=>!f(e));if(i.length<2)continue;let a=[];for(let e of i)a.push(s+Math.cos(e)*(m+.05),c+Math.sin(e)*(m+.05));for(let e of[...i].reverse())a.push(s+Math.cos(e)*(p-.05),c+Math.sin(e)*(p-.05));e.poly(a).fill($l).stroke({width:.04,color:L});let o=[];for(let e of i)o.push(s+Math.cos(e)*m,c+Math.sin(e)*m);for(let e of[...i].reverse())o.push(s+Math.cos(e)*p,c+Math.sin(e)*p);e.poly(o).fill(Xl);let l=[];for(let e of i)l.push(s+Math.cos(e)*(p+.11),c+Math.sin(e)*(p+.11));for(let e of[...i].reverse())l.push(s+Math.cos(e)*p,c+Math.sin(e)*p);e.poly(l).fill({color:Zl,alpha:.8});let u=i[Math.floor(i.length/2)];e.moveTo(s+Math.cos(u-.1)*(m-.05),c+Math.sin(u-.1)*(m-.05)).lineTo(s+Math.cos(u+.05)*(m-.05),c+Math.sin(u+.05)*(m-.05)).stroke({width:.03,color:16777215,alpha:.85})}for(let t=0;t<12;t++){let n=t/12*Math.PI*2;f(n)||e.moveTo(s+Math.cos(n)*(p-.06),c+Math.sin(n)*(p-.06)).lineTo(s+Math.cos(n)*(m+.06),c+Math.sin(n)*(m+.06))}e.stroke({width:.05,color:Ql,cap:`round`})}function ou(e,t){let n=new Map;return e.rooms.forEach((e,r)=>{let i=t?.polys[r];e.kind===`open to below`&&e.shape===1&&i?.length&&n.set(r,i)}),n}function su(e,t,n,r,i){let a=5660779,o=(e,t)=>{let n=n=>Math.max(0,Math.min(255,Math.round((e>>n&255)*t)));return n(16)<<16|n(8)<<8|n(0)},s=ou(t,i),c=s.size?Ga(t,n,r):[];t.rooms.forEach((l,u)=>{if(l.kind!==`roof`)return;let[d,f,p,m,h]=[1/0,1/0,-1/0,-1/0,0];for(let e=0;e<n*r;e++){if(t.cells[e]!==u)continue;let[r,i]=[e%n,Math.floor(e/n)];[d,f,p,m,h]=[Math.min(d,r),Math.min(f,i),Math.max(p,r+1),Math.max(m,i+1),h+1]}if(!h)return;let g=[...s.keys()].find(e=>{let t=c[e];return!!t&&t[0]>d&&t[2]<p&&t[1]>f&&t[3]<m});if(g!==void 0&&i){let t=c[g],[n,r]=[(t[0]+t[2])/2,(t[1]+t[3])/2],s=Math.min(t[2]-t[0],t[3]-t[1])/2,l=i.real?Math.min(...i.parts.map(e=>q([n,r],e)))-J-.85:Math.min(p-n,n-d,m-r,r-f)-.15;if(l>s+.4){let t=(e,t)=>[n+e*Math.cos(t),r+e*Math.sin(t)];for(let n=0;n<64;n++){let[r,i]=[n/64*2*Math.PI,(n+1)/64*2*Math.PI];e.poly([...t(l,r),...t(l,i+.002),...t(s,i+.002),...t(s,r)]).fill(o(a,.975+.175*Math.sin((r+i)/2)))}for(let t=s+.45;t<l-.1;t+=.45)e.circle(n,r,t);e.stroke({width:.03,color:3093819,alpha:.35});for(let n=0;n<16;n++){let r=n/16*2*Math.PI;e.moveTo(...t(s,r)).lineTo(...t(l,r))}e.stroke({width:.04,color:9080985,alpha:.6}),e.circle(n,r,l).stroke({width:.06,color:L}),e.circle(n,r,s).stroke({width:.08,color:L});return}}if(h!==(p-d)*(m-f)){for(let i=0;i<n*r;i++)t.cells[i]===u&&e.rect(i%n,Math.floor(i/n),1,1);e.fill(a);return}let _=p-d>=m-f,v=(_?m-f:p-d)/2,[y,b]=_?[[d+v,(f+m)/2],[p-v,(f+m)/2]]:[[(d+p)/2,f+v],[(d+p)/2,m-v]],x=_?[[[d,f,p,f,...b,...y],1.15],[[d,m,p,m,...b,...y],.8],[[d,f,...y,d,m],1],[[p,f,...b,p,m],.9]]:[[[d,f,d,m,...b,...y],1.15],[[p,f,p,m,...b,...y],.8],[[d,f,...y,p,f],1],[[d,m,...b,p,m],.9]];for(let[t,n]of x)e.poly(t).fill(o(a,n));for(let t=.45;t<v-.1;t+=.45)e.rect(d+t,f+t,p-d-2*t,m-f-2*t);e.stroke({width:.03,color:3093819,alpha:.35}),e.moveTo(d,f).lineTo(...y).lineTo(d+(_?0:p-d),f+(_?m-f:0)),e.moveTo(p,m).lineTo(...b).lineTo(p-(_?0:p-d),m-(_?m-f:0)),e.stroke({width:.05,color:9080985,alpha:.8}),e.moveTo(...y).lineTo(...b).stroke({width:.09,color:10133672}),e.rect(d,f,p-d,m-f).stroke({width:.06,color:L})})}var cu=new WeakMap;function lu(e,t,n,r,i){let a=ou(t,i),o=e=>{let[i,a]=[Math.floor(e[0]),Math.floor(e[1])];return i>=0&&a>=0&&i<n&&a<r?t.cells[a*n+i]:-1},s=e=>{let t=[(e.a[0]+e.b[0])/2,(e.a[1]+e.b[1])/2],n=e.a[0]===e.b[0]?[.5,0]:[0,.5];return a.has(o([t[0]-n[0],t[1]-n[1]]))||a.has(o([t[0]+n[0],t[1]+n[1]]))},c=e=>{let n=[(e.a[0]+e.b[0])/2,(e.a[1]+e.b[1])/2],r=e.a[0]===e.b[0]?[.5,0]:[0,.5];return[o([n[0]-r[0],n[1]-r[1]]),o([n[0]+r[0],n[1]+r[1]])].some(e=>e>=0&&t.rooms[e].kind===`garth`)},l=t.walls.filter(e=>e.rail&&!s(e)),u=l.filter(e=>!c(e)).map(e=>[e.a,e.b]),d=l.filter(c).map(e=>[e.a,e.b]);for(let[e,n]of a){let r=ua(n);u.push(...da(r,n=>{let i=r[n],a=o([(i.a[0]+i.b[0])/2+i.out[0]*.35,(i.a[1]+i.b[1])/2+i.out[1]*.35]);return a>=0&&a!==e&&bs.has(t.rooms[a].kind)}))}let f=t=>{for(let n of t){e.moveTo(n[0][0],n[0][1]);for(let t of n.slice(1))e.lineTo(t[0],t[1])}},p=(t,n,r)=>{for(let i of t){let t=r,a=0;for(let r=0;r+1<i.length;r++){let[o,s]=[i[r],i[r+1]],c=Math.hypot(s[0]-o[0],s[1]-o[1]);for(;t<=a+c+1e-6;t+=1){let r=c>0?(t-a)/c:0;e.circle(o[0]+(s[0]-o[0])*r,o[1]+(s[1]-o[1])*r,n)}a+=c}}};d.length&&(f(d),e.stroke({width:.2,color:4867392,cap:`butt`,join:`round`}),f(d),e.stroke({width:.12,color:11840926,cap:`butt`,join:`round`}),p(d,.1,.5),e.fill(7235420),p(d,.055,.5),e.fill(14209212)),u.length&&(f(u),e.stroke({width:.16,color:4008471,cap:`round`,join:`round`}),f(u),e.stroke({width:.07,color:10779210,cap:`round`,join:`round`}),p(u,.09,0),e.fill(4008471))}function uu(e,t,n,r,i){let a=t.walls.filter(e=>e.arcade);if(!a.length)return;let o=(e,i)=>{let[a,o]=[Math.floor(e),Math.floor(i)];return a>=0&&o>=0&&a<n&&o<r?t.cells[o*n+a]:-1},s=[];for(let t of a){let n=Math.hypot(t.b[0]-t.a[0],t.b[1]-t.a[1]);if(n<1e-6)continue;let[r,a]=[(t.b[0]-t.a[0])/n,(t.b[1]-t.a[1])/n],c=[(t.a[0]+t.b[0])/2,(t.a[1]+t.b[1])/2],[l,u]=[-a,r];o(c[0]+l*.5,c[1]+u*.5)>=0&&([l,u]=[-l,-u]);let d=i?J:0,[f,p,m,h]=[t.a[0]+l*d,t.a[1]+u*d,t.b[0]+l*d,t.b[1]+u*d];e.moveTo(f,p).lineTo(m,h).stroke({width:.05,color:4867392,alpha:.45});let g=Math.max(1,Math.round(n/du));for(let e=0;e<=g;e++)s.push([f+(m-f)*e/g,p+(h-p)*e/g])}let c=.2;for(let[t,n]of s)e.rect(t-c,n-c,2*c,2*c);e.fill(9406330).stroke({width:.06,color:L});for(let[t,n]of s)e.rect(t-c*.55,n-c*.55,1.1*c,1.1*c);e.fill(13222318)}var du=2,fu=new Set([`inn yard`,`dirt yard`]);function pu(e,t,n,r){let i=(e,i)=>{let[a,o]=[Math.floor(e),Math.floor(i)],s=a>=0&&o>=0&&a<n&&o<r?t.cells[o*n+a]:-1;return s>=0?s:-1},a=(e,n)=>{let r=i(e,n);return r>=0&&fu.has(t.rooms[r].kind)},o=[];for(let e of t.doors){if(e.kind!==`arch`)continue;let t=o[o.length-1],n=t&&(t.b[0]-t.a[0])*(e.b[1]-e.a[1])===(t.b[1]-t.a[1])*(e.b[0]-e.a[0]);n&&t.b[0]===e.a[0]&&t.b[1]===e.a[1]?t.b=[e.b[0],e.b[1]]:n&&t.a[0]===e.b[0]&&t.a[1]===e.b[1]?t.a=[e.a[0],e.a[1]]:o.push({a:[e.a[0],e.a[1]],b:[e.b[0],e.b[1]]})}for(let n of o){let r=Math.hypot(n.b[0]-n.a[0],n.b[1]-n.a[1]);if(r<1.5||r>3.5)continue;let[o,s]=[(n.b[0]-n.a[0])/r,(n.b[1]-n.a[1])/r],[c,l]=[-s,o],u=[(n.a[0]+n.b[0])/2,(n.a[1]+n.b[1])/2];if(a(u[0]+c*.5,u[1]+l*.5)||([c,l]=[-c,-l]),!a(u[0]+c*.5,u[1]+l*.5))continue;let d=(e,t)=>[n.a[0]+o*e+c*t,n.a[1]+s*e+l*t],f=0;for(;f<12;){let e=f+.5,n=[.5,r-.5].every(t=>a(...d(t,e))),o=[-.5,r+.5].every(n=>{let r=i(...d(n,e));return r>=0&&!fu.has(t.rooms[r].kind)});if(!n||!o)break;f++}if(f<1)continue;let p=(t,n,r,i)=>{let a=[d(t,r),d(n,r),d(n,i),d(t,i)];e.poly(a.flat())};p(0,r,0,f),e.fill({color:2826777,alpha:.1}),p(0,r,.35,f-.35),e.fill({color:2826777,alpha:.07});for(let[t,n]of[[-.4,0],[f,f+.4]])p(0,r,t,n),e.fill({color:2826777,alpha:.05});for(let t of[r/2-.5,r/2+.5])p(t-.065,t+.065,-.9,f+.9),e.fill({color:3878948,alpha:.16});let m=Math.max(3,Math.round(r/.48));for(let t of[0,f])for(let n=0;n<m;n++)p(r*n/m+.02,r*(n+1)/m-.02,t-.3,t+.3),e.fill([10327171,9208948,10853771][(n*7+ +!!t)%3]).stroke({width:.025,color:L,alpha:.45});for(let[t,n]of[[.04,.2],[r-.2,r-.04]])p(t,n,.4,.4+r/2),e.fill(7228205).stroke({width:.03,color:L}),p(t+.04,n-.04,.48,.32+r/2),e.fill(9069632);for(let t of[0,f])for(let n of[-.28,r+.28]){let[r,i]=d(n,t),a=.3;e.rect(r-a+.06,i-a+.06,2*a,2*a).fill({color:2826777,alpha:.22}),e.rect(r-a,i-a,2*a,2*a).fill(9735035).stroke({width:.05,color:L}),e.rect(r-a*.6,i-a*.6,1.2*a,1.2*a).fill(12892836)}}}var[mu,hu]=[Je.indexOf(`dome`),Je.indexOf(`flat`)];function gu(e,t){let n=e.walls.filter(e=>!e.exterior&&!e.rail),r=(n,r)=>n<0||r<0||n>=t?-1:e.cells[r*t+n]??-1;return e.cells.forEach((i,a)=>{if(i<0||e.rooms[i].kind===`roof terrace`)return;let[o,s]=[a%t,Math.floor(a/t)],c=(e,t)=>n.push({a:e,b:t,exterior:!1});r(o,s-1)<0&&c([o,s],[o+1,s]),r(o,s+1)<0&&c([o,s+1],[o+1,s+1]),r(o-1,s)<0&&c([o,s],[o,s+1]),r(o+1,s)<0&&c([o+1,s],[o+1,s+1])}),n}function _u(e,t,n){if(!e.roof||e.roof.outline.length<3)return null;let{axis:r,across:i,origin:a}=e,o=e.roof.outline.flatMap(([e,t])=>[(r[0]*e+i[0]*t)*64,(r[1]*e+i[1]*t)*64]),s=wi(e.roof.style,...e.roof.look),c=t.furniture.filter(e=>e.kind===`roof_dome`),l=e=>[e.x+e.w/2,e.y+e.h/2],u=s.shape===mu?P(o,B).map(([e,t,n])=>[(e*r[0]+t*r[1])/64,(e*i[0]+t*i[1])/64,n/64]):[],d=c.length===u.length&&c.every(e=>u.some(([t,n])=>Math.hypot(l(e)[0]-t,l(e)[1]-n)<1.5)),p=pn([{...s,shape:s.shape===mu&&!d?hu:s.shape,pts:o,floors:Math.max(1,e.levels.filter(e=>e.z>=0).length-1),tower:0,top:0,idx:Ci(a[0]/5+o[0]/64,a[1]/5+o[1]/64),parts:[],plan:{o:[0,0],u:r,items:[...t.furniture.filter(e=>e.kind!==`roof_dome`),{x:e.stairs[0],y:e.stairs[1],w:e.stairs[2],h:e.stairs[3]}].map(({x:e,y:t,w:n,h:r})=>({what:0,x:e,y:t,w:n,h:r,v:0}))}}],0,!1),m=new b({attributes:{aPos:{buffer:p.pos,format:`float32x2`},aColor:{buffer:p.color,format:`float32x4`},aRoof:{buffer:p.roof,format:`float32x4`}},indexBuffer:p.index}),_=new h({uPxPerSq:{value:n,type:`f32`}}),y=new f({glProgram:g.from({vertex:ec,fragment:$s,name:`battle-roofs`}),resources:{roofFrame:_}}),x=new it({geometry:m,shader:y});return x.setFromMatrix(new v(r[0]/64,i[0]/64,r[1]/64,i[1]/64,0,0)),{mesh:x,uniforms:_,domes:d?u:c.map(e=>[...l(e),Math.min(e.w,e.h)/2]),own:e=>e.kind===`roof_dome`&&d,free:()=>{y.destroy(),m.destroy()}}}var vu=9325624,yu={"felt sanctuary":4610426,"felt hall":6251320},bu=12095560,xu=9984580,Su=10518618,Cu=.36;function wu(e,t,n,r,i=40){let a=[];for(let o=0;o<i;o++){let s=o/i*Math.PI*2,c=n*(1+.012*(Y(r,o%(i-1),5)-.5));a.push(e+Math.cos(s)*c,t+Math.sin(s)*c)}return a}function Tu(e,t,n,r,i){let[a,o]=[-n[1],n[0]],[s,c]=[r/2,i/2];return[e-n[0]*s-a*c,t-n[1]*s-o*c,e+n[0]*s-a*c,t+n[1]*s-o*c,e+n[0]*s+a*c,t+n[1]*s+o*c,e-n[0]*s+a*c,t-n[1]*s+o*c]}function Eu(e,t,n,r=vu){let[i,a]=t.c,o=Math.round(i*97+a*31),s=t.south;if(n){let[e,t]=[(n.a[0]+n.b[0])/2-i,(n.a[1]+n.b[1])/2-a],r=Math.hypot(e,t);r>.1&&(s=[e/r,t/r])}let c=[-s[1],s[0]],l=Math.max(.9,t.r-.6),u=.5,d=t.r-.75,f=Tu(i-s[0]*d,a-s[1]*d,c,Math.min(1.5,t.r),.7);e.poly(f).fill(6965812).stroke({width:Du,color:L,join:`round`}),e.poly(Tu(i-s[0]*d,a-s[1]*d,c,Math.min(1.5,t.r)-.16,.54)).stroke({width:.02,color:bu}),e.poly(wu(i,a,l,o)).fill(bu).stroke({width:Du,color:L,join:`round`}),e.poly(wu(i,a,l-.09,o+1)).fill(r),e.poly(wu(i,a,l-.16,o+2)).stroke({width:.018,color:5911588});let p=(l-.16+u)/2,m=Math.max(6,Math.round(Math.PI*2*p/.42));for(let t=0;t<m;t++){let n=t/m*Math.PI*2,[r,o]=[i+Math.cos(n)*p,a+Math.sin(n)*p],[s,c]=[Math.cos(n),Math.sin(n)],[l,u]=[.11,.07];e.poly([r-s*l,o-c*l,r-c*u,o+s*u,r+s*l,o+c*l,r+c*u,o-s*u]).fill(bu),e.circle(r,o,.022).fill(5911588)}e.poly(wu(i,a,u,o+3,24)).fill(9402974).stroke({width:Du,color:L,join:`round`});let h=t.r-.3,g=l-.25,_=h-g;if(_>.2){let t=(h+g)/2;e.poly(Tu(i+s[0]*t,a+s[1]*t,s,_,.72)).fill(5664874).stroke({width:Du,color:L,join:`round`}),e.poly(Tu(i+s[0]*t,a+s[1]*t,s,_-.14,.56)).stroke({width:.02,color:bu})}}var Du=.025;function Ou(e,t,n){let[[r,i],a]=[t.c,t.r],o=Math.PI*2,s=n.map(e=>{let t=e.outer??[(e.a[0]+e.b[0])/2,(e.a[1]+e.b[1])/2];return{at:Math.atan2(t[1]-i,t[0]-r),half:Math.asin(Math.min(.95,Math.min(Math.hypot(e.b[0]-e.a[0],e.b[1]-e.a[1]),.95))/2/a)}}),c=[];if(!s.length)c.push([0,o]);else{let e=s.map(e=>[e.at-e.half,e.at+e.half]).sort((e,t)=>e[0]-t[0]);for(let t=0;t<e.length;t++){let n=t+1<e.length?e[t+1][0]:e[0][0]+o;n-e[t][1]>.05&&c.push([e[t][1],n])}}let l=(e,t)=>[r+Math.cos(e)*t,i+Math.sin(e)*t],u=Cu/2-.05,d=.1;for(let[t,n]of c){let r=n-t>=o-1e-9,i=Math.max(2,Math.ceil((n-t)*a/.2)),s=Array.from({length:i+1},(e,r)=>t+(n-t)*r/i),c=e=>s.flatMap(t=>l(t,e)),f=(e,t)=>r?null:[...c(t),...s.slice().reverse().flatMap(t=>l(t,e))];for(let[t,n,r]of[[a-Cu/2,a+Cu/2,L],[a-u,a+u,Su]]){let i=f(t,n);i?e.poly(i).fill(r):e.poly(c(n)).fill(r).poly(c(t)).cut()}for(let t=0;t<i;t++){let[n,r,i,o]=[l(s[t],a-d),l(s[t],a+d),l(s[t+1],a-d),l(s[t+1],a+d)];e.moveTo(n[0],n[1]).lineTo(o[0],o[1]),e.moveTo(r[0],r[1]).lineTo(i[0],i[1])}e.stroke({width:.022,color:6176808,cap:`round`})}}function ku(e,t,n,r){let i=r.c,a=Math.hypot(t.b[0]-t.a[0],t.b[1]-t.a[1])||1,o=[(t.b[0]-t.a[0])/a,(t.b[1]-t.a[1])/a],[s,c]=[(t.a[0]+t.b[0])/2-i[0],(t.a[1]+t.b[1])/2-i[1]],l=r.r/(Math.hypot(s,c)||1),[u,d]=[i[0]+s*l,i[1]+c*l],f=Math.min(a,.95),[p,m,h,g]=[u-o[0]*f/2,d-o[1]*f/2,u+o[0]*f/2,d+o[1]*f/2],_=(i[0]-u)*-o[1]+(i[1]-d)*o[0]>=0?1:-1,v=[-o[1]*_,o[0]*_];for(let[t,n]of[[p,m],[h,g]])e.poly(Tu(t,n,o,.12,.39999999999999997)).fill(7227948).stroke({width:Du,color:L,join:`round`});let y=(f-.12)/2,b=(t,n,r,i)=>{e.poly(Tu(t,n,r,i,.16)).fill(xu).stroke({width:Du,color:L,join:`round`}),e.poly(Tu(t,n,r,i-.08,.08)).stroke({width:.016,color:bu});let[a,o]=[.06,.04];e.poly([t-r[0]*a,n-r[1]*a,t-r[1]*o,n+r[0]*o,t+r[0]*a,n+r[1]*a,t+r[1]*o,n-r[0]*o]).fill(bu)};if(!n){for(let e of[-1,1])b(u+o[0]*e*y*.5,d+o[1]*e*y*.5,o,y);return}for(let[e,t]of[[p+o[0]*.06,m+o[1]*.06],[h-o[0]*.06,g-o[1]*.06]])b(e+v[0]*y*.5,t+v[1]*y*.5,v,y)}var Au=1.75,ju=1,Mu=.85,Nu=1,Pu=new WeakMap,Fu=null,Iu=()=>Fu??=new b({attributes:{aPosition:{buffer:new Float32Array([0,0,1,0,1,1,0,1]),format:`float32x2`},aUV:{buffer:new Float32Array([0,0,1,0,1,1,0,1]),format:`float32x2`}},indexBuffer:new Uint32Array([0,1,2,0,2,3])});function Lu(e){let t=new nd({id:`u:warmup`,settlement:0,building:0,name:null,function:`dungeon`,origin:[0,0],axis:[1,0],across:[0,1],nx:2,ny:2,levels:[{z:-1,name:``,elevation_ft:0,cells:[0,0,-1,0],rooms:[{kind:`chamber`,squares:3,raise_ft:0,center:[1,1]}],walls:[],doors:[],windows:[],furniture:[],roof:!1,has_stairs:!1,natural:!1}],entry_level:0,stairs:[0,0,0,0]},0),n=De.create({width:4,height:4});e.render({container:t.container,target:n}),n.destroy(!0),t.destroy()}var Ru=e=>e.charAt(0).toUpperCase()+e.slice(1),zu=(e,t)=>{let n=t?/^(.*\b(?:up|down)) to the .+$/.exec(e):null;return n?`${Ru(n[1])} to ${t}`:Ru(e)+(t?` · ${t}`:``)},Bu=e=>(Math.round(e)%24576+24576)%24576,Vu=4867639,Hu=!0;function Uu(e){Hu=e}var Wu=2.4,Gu=1.7,Ku=1.35,qu=11568724,Ju=10,Yu={treasure:11041308,"read-aloud":3104660,trap:10566182,secret:6176646,monster:4612394};function Xu(e){let t=e&&Yu[e]||7031340,n=new V().circle(0,0,11.5).fill({color:2760468,alpha:.55}).circle(0,0,Ju).fill(16182480).stroke({width:2,color:t}),r={width:1.4,color:t,cap:`round`,join:`round`};switch(e){case`treasure`:n.roundRect(-5,-1.5,10,6,1).fill(15255146).stroke(r),n.moveTo(-5,-1.5).quadraticCurveTo(0,-6.5,5,-1.5).stroke(r),n.moveTo(-5,1).lineTo(5,1).stroke(r),n.rect(-1,.2,2,2.4).fill(t);break;case`read-aloud`:n.ellipse(0,-1.2,5.6,4).stroke(r),n.moveTo(-2.6,2.3).lineTo(-3.8,5.4).lineTo(0,2.7).stroke(r),n.moveTo(-2.8,-2.2).lineTo(2.8,-2.2).moveTo(-2.8,-.2).lineTo(1.6,-.2).stroke({...r,width:1.1});break;case`trap`:n.moveTo(-5.5,3.6).lineTo(5.5,3.6).stroke(r),n.moveTo(-5,3.6).lineTo(-3.7,-1.8).lineTo(-2.2,1.6).lineTo(-.8,-3.6).lineTo(.8,1.6).lineTo(2.2,-1.8).lineTo(3.7,1.6).lineTo(5,3.6).stroke(r);break;case`secret`:n.circle(0,-1.8,2.4).fill(t),n.poly([-1.3,-.6,1.3,-.6,2.2,4.6,-2.2,4.6]).fill(t);break;case`monster`:n.moveTo(-4.4,1.2).quadraticCurveTo(-5.4,-5.6,0,-5.8).quadraticCurveTo(5.4,-5.6,4.4,1.2).lineTo(2.6,2.4).lineTo(2.6,4.8).lineTo(-2.6,4.8).lineTo(-2.6,2.4).closePath().fill(15984585).stroke(r),n.circle(-1.9,-1.4,1.3).circle(1.9,-1.4,1.3).fill(t),n.moveTo(-.9,3).lineTo(-.9,4.8).moveTo(.9,3).lineTo(.9,4.8).stroke({...r,width:1});break;default:n.moveTo(-3.6,-5).lineTo(1.6,-5).lineTo(3.8,-2.8).lineTo(3.8,5).lineTo(-3.6,5).closePath().fill(16775920).stroke(r),n.moveTo(-1.8,-1.6).lineTo(2,-1.6).moveTo(-1.8,.8).lineTo(2,.8).moveTo(-1.8,3).lineTo(.8,3).stroke({...r,width:1})}let i=new k;return i.addChild(n),i}var Zu=8222573,Qu=1314828;function $u(e,t,n,r){let i=[...new Set(t.map(n))].sort((e,t)=>t-e);for(let[a,o]of[[L,0],[r,oo*2]])for(let r of i){for(let i of t)n(i)===r&&e.moveTo(i.a[0],i.a[1]).lineTo(i.b[0],i.b[1]);e.stroke({width:r-o,color:a,cap:`square`})}}function ed(e,t){if(!t.length)return;let n=([e,t],[n,r],i,a)=>[e-n*i-r*a,t-r*i+n*a,e+n*i-r*a,t+r*i+n*a,e+n*i+r*a,t+r*i-n*a,e-n*i+r*a,t-r*i-n*a];for(let[r,i]of t)e.poly(n(r,i,.33,.12));e.fill(L);for(let[r,i]of t)e.poly(n(r,i,.29,.075));e.fill(Ts);for(let[r,i]of t)e.poly(n(r,i,.018,.08));e.fill(L)}function td(e){return No.has(e.kind)||e.kind===`outfall`||e.kind===`exit`&&/grate/i.test(e.name??``)}var nd=class e{interior;sea;peek;ghost;style;tile;static names={};static paving=[1,1,1];static ways={};static tops={};static renderer=null;static picked=null;static pickedAt=0;static notes=[];static notesOn=!0;container=new k;pickedRoom=new V;pickedName=new k;pickedSpot=null;pickedRi=-1;dim=new o(l.WHITE);yardDim=new V;dimmed=!1;plan=new k;ghostLayer=new k;ghostKey=``;labels=new k;level=0;labelSpots=[];marks=new k;npcs=[];markSpots=[];cam=null;yard=null;terrace=null;under=null;fields=new Map;runs=new WeakMap;rough=new Map;anchors=new WeakMap;shown;concealed=null;light=[-Math.SQRT1_2,-Math.SQRT1_2];wallColor=L;warming=null;constructor(t,n,r=!1,i=!1,a={player:!1,doors:null},o=!1,s,c,l,u=!1){if(this.interior=t,this.sea=n,this.peek=r,this.ghost=i,this.style=a,this.tile=o,this.shown=t,this.conceal(),!l||l===this.shown)for(let[e,t]of s??[])this.fields.set(e,t);this.dimmed=this.dim.visible=!r&&!i&&!o,this.dim.tint=this.hidesSurface?Vu:1314828,this.dim.alpha=this.hidesSurface?1:this.underground?rs:.55,this.labels.visible=!r&&!i,this.marks.visible=!r&&!i&&!a.player,this.container.addChild(this.dim,this.yardDim,this.plan,this.pickedRoom,this.ghostLayer,this.labels,this.pickedName,this.marks),this.level=Math.max(0,Math.min(t.levels.length-1,c??t.entry_level));let[d,f]=[-Math.SQRT1_2,-Math.SQRT1_2],p=Math.round(Math.atan2(d*t.across[0]+f*t.across[1],d*t.axis[0]+f*t.axis[1])/(Math.PI/4))*(Math.PI/4);if(this.light=[Math.cos(p),Math.sin(p)],u&&e.renderer){this.warming=this.warmLevel(this.level);return}this.draw(),!r&&!i&&!o&&t.levels.length>1&&e.renderer&&(this.warming=this.warmLevels())}*warmLevels(){let e=this.level,t=this.shown.levels.map((e,t)=>t).filter(t=>t!==e).sort((t,n)=>Math.abs(t-e)-Math.abs(n-e)||t-n);for(let e of t){for(;this.underground&&!this.fields.has(e);)yield!1;yield*this.warmLevel(e)}}*warmLevel(t){let n=$i.for(e.renderer);for(let e of this.shown.levels[t].furniture){if(e.sprite||!this.drawnAsItem(e,t))continue;let r=this.level;this.level=t;try{n.get(this.itemKey(e),t=>this.drawItem(t,e),[e.x,e.y])}finally{this.level=r}yield!0}}warmFor(t){let n=performance.now(),r=!1;for(;this.warming&&performance.now()-n<t;){let e=this.warming.next();if(e.done)this.warming=null;else if(e.value)r=!0;else break}r&&$i.for(e.renderer).flush()}drawSoon(){let e=performance.now();return this.warmFor(2),this.warming||performance.now()-e>1.5?!1:(this.redraw(),!0)}drawnAsItem(e,t=this.level){return this.underground&&(e.kind===`sewage`||e.kind===`lava`||e.kind===`mycelium`)||qo.has(e.kind)||Jo.has(e.kind)||e.kind===`winder`||e.kind===`stair_well`||e.kind===`platform`||e.kind===`balcony`||this.style.player&&e.kind===`key`||this.tile&&e.kind===`continues`?!1:!(this.style.player&&this.hiddenHazard(e,t))}hiddenHazard(e,t){return ni(e.hazard)&&!this.style.hazards?.(Ze(this.shown.id,t),this.interior.levels[t].furniture.indexOf(e))}get underground(){return/^[uwky]:/.test(this.shown.id)}get hidesSurface(){return this.underground&&this.dimmed}linkAt(e,t){let[n,r]=this.toGrid(e,t),[i,a]=[Math.floor(n),Math.floor(r)];return this.shown.levels[this.level].links?.find(e=>e.x===i&&e.y===a)?.to??null}roomAt(e,t){let n=this.shown,[r,i]=this.toGrid(e,t).map(Math.floor),a=r>=0&&i>=0&&r<n.nx&&i<n.ny?n.levels[this.level]?.cells[i*n.nx+r]??-1:-1;return a>=0?`r:${n.id}:${this.level}:${a}`:null}noteMoves(e,t){let n=this.roomAt(e,t);if(!n)return[];let r=Number(n.slice(n.lastIndexOf(`:`)+1)),i=this.toGrid(e,t),a=[Math.round(i[0]*100)/100,Math.round(i[1]*100)/100];return[{kind:`room`,label:`Notes on ${this.roomName(this.level,r)}`,id:n,at:[e,t]},{kind:`note`,label:`Add a note here`,site:this.shown.id,level:this.level,grid:a,at:[e,t]}]}movesAt(t,n){let r=this.shown,[i,a]=this.toGrid(t,n),[o,s]=[Math.floor(i),Math.floor(a)];if(o<0||s<0||o>=r.nx||s>=r.ny)return[];let c=r.levels[this.level],l=r.levels.length,u=[],d=this.toWorld(o+.5,s+.5),f=(e,t,n)=>({kind:`level`,label:`${Ru(n??`go ${t}`)} to ${this.levelName(e)}`,level:e,from:r.id,at:d}),p=this.wayNear(c,i,a),m=p??is(c,o,s)??c.furniture.find(e=>e.kind===`outfall`&&as(e,i,a)),h=p?void 0:c.links?.find(e=>e.far&&e.x===o&&e.y===s);h?.far&&u.push({kind:`site`,label:this.linkText(h),to:h.to,from:r.id,at:d,far:h.far});let g=p?this.wayLink(c,p):h?void 0:c.links?.find(e=>e.x===o&&e.y===s),_=g&&e.siteName(g.to);g&&u.push({kind:`site`,label:zu(m?.name??`follow the way through`,_),to:g.to,from:r.id,at:d}),m&&!g&&!h&&(m.kind===`exit`?u.push({kind:`surface`,label:`Up to the surface (${m.name.toLowerCase()})`,at:d}):m.kind===`outfall`?u.push({kind:`surface`,label:`Out into the open (${m.name.toLowerCase()})`,at:this.toWorld(m.x+.5,m.y+.5)}):m.kind===`up`&&this.level+1<l?u.push(f(this.level+1,`up`,m.name)):m.kind===`down`&&this.level>0&&u.push(f(this.level-1,`down`,m.name)));let[v,y,b,x]=r.stairs;if(!this.underground&&c.has_stairs&&o>=v&&o<v+b&&s>=y&&s<y+x&&(this.level+1<l&&r.levels[this.level+1].has_stairs&&u.push(f(this.level+1,`up`,`stairs up`)),this.level>0&&r.levels[this.level-1].has_stairs&&u.push(f(this.level-1,`down`,`stairs down`))),!this.underground&&m?.kind===`winder`){let{up:e,down:t}=kl(r,this.level);e.has(`${o},${s}`)&&u.push(f(this.level+1,`up`,`up the winding stair`)),t.has(`${o},${s}`)&&u.push(f(this.level-1,`down`,`down the winding stair`))}if(!this.underground&&this.level===r.entry_level){let e=c.doors.find(e=>{if(e.kind!==`front`&&e.kind!==`back`&&e.kind!==`arch`)return!1;let[t,n]=[(e.a[0]+e.b[0])/2,(e.a[1]+e.b[1])/2];return Math.abs(i-t)<.9&&Math.abs(a-n)<.9});e&&u.push({kind:`surface`,label:e.kind===`arch`?`Leave by the carriage arch`:`Leave by the ${e.kind} door`,at:this.toWorld(...this.outside(e))})}return u}outside(e){let[t,n]=[(e.a[0]+e.b[0])/2,(e.a[1]+e.b[1])/2],[r,i]=e.a[0]===e.b[0]?[1,0]:[0,1],a=this.shown.levels[this.level],o=((e,t)=>{let[n,r]=[Math.floor(e),Math.floor(t)];return n>=0&&r>=0&&n<this.shown.nx&&r<this.shown.ny&&a.cells[r*this.shown.nx+n]>=0})(t+r*.5,n+i*.5)?-1:1;return[t+r*.5*o,n+i*.5*o]}get sewer(){return this.shown.id.startsWith(`w:`)}get currentLevel(){return this.level}setLevel(e){let t=this.shown.levels.length;this.level=Math.max(0,Math.min(t-1,e)),this.draw()}prefetch(e){if(this.underground)for(let t=0;t<this.shown.levels.length;t++)this.fields.has(t)||e(this.shown,t).then(e=>{!this.dead&&!this.fields.has(t)&&this.fields.set(t,e)})}redraw(){this.conceal(),this.draw()}static seenBy(t,n){if(!n.player)return{shown:t,hidden:null};let r=Ze(t.id,t.entry_level);return Tc(t,e=>{let t=n.doors?.(r,e);return!!t&&!!(t.found||t.open)},e.partyIn(t,n),n.entered??=new Map)}static partyIn(e,t){let[n,r]=[Math.round(e.origin[0]/5),Math.round(e.origin[1]/5)];return(t.party?.(`w:${e.settlement}`)??[]).map(([e,t])=>[e-n,t-r])}conceal(){if(!this.tile)return;let{shown:t,hidden:n}=e.seenBy(this.interior,this.style);this.concealed=n,t!==this.shown&&(this.shown=t,this.fields.clear(),this.rough.clear(),this.anchors=new WeakMap,this.wayItems=null,this.freeUnder())}concealedAt(e,t){if(!this.concealed)return!1;let[n,r]=this.toGrid(e,t).map(Math.floor);return n>=0&&r>=0&&n<this.interior.nx&&r<this.interior.ny&&this.concealed[r*this.interior.nx+n]===1}partyMoved(){let{nx:t,ny:n}=this.interior,r=this.concealed;r&&e.partyIn(this.interior,this.style).some(([e,i])=>e>=0&&i>=0&&e<t&&i<n&&r[Math.floor(i)*t+Math.floor(e)])&&this.redraw()}update(t){this.cam=t;let n=this.shown,[r,i]=t.worldToScreen(n.origin[0],n.origin[1]),a=5*t.ppf;for(let e of[this.plan,this.pickedRoom,this.ghostLayer])e.position.set(r,i),e.rotation=Math.atan2(n.axis[1],n.axis[0]),e.scale.set(a);this.under&&(this.under.uniforms.uniforms.uTime=performance.now()/1e3,this.under.uniforms.uniforms.uGrid=+!!Hu),this.terrace&&(this.terrace.uniforms.uniforms.uPxPerSq=a),this.yard&&(this.yard.uniforms.uniforms.uPxPerSq=a,this.yard.uniforms.uniforms.uGrid=+!!Hu),this.warming&&this.warmFor(1.5);let o=Math.hypot(t.width,t.height);this.dim.position.set((t.width-o)/2,(t.height-o)/2),this.dim.width=this.dim.height=o;let s=this.shown.yard,c=this.dimmed&&s?.length===4&&!this.underground&&(this.shown.levels[this.level]?.z??-1)>=0;this.dim.visible=this.dimmed&&!c,this.yardDim.visible=c,c&&(this.yardDim.clear(),this.yardDim.rect(this.dim.position.x,this.dim.position.y,o,o).fill({color:this.dim.tint,alpha:this.dim.alpha}),this.yardDim.poly(s.flatMap(([e,n])=>t.worldToScreen(...this.toWorld(e,n)))).cut());for(let e of this.labelSpots){e.text.rotation=-t.turn;let n=this.toWorld(e.x,e.y),[r,i]=t.worldToScreen(n[0],n[1]);e.text.position.set(r,i),e.text.visible=e.min*a>70&&e.ri!==this.pickedRi}if(this.placeWays(t,a),this.pickedSpot){this.pickedName.position.set(...t.worldToScreen(...this.toWorld(...this.pickedSpot))),this.pickedName.rotation=-t.turn,!e.pickedAt&&a>=12&&(e.pickedAt=performance.now());let n=e.pickedAt?(performance.now()-e.pickedAt)/1e3:Wu;this.pickedRoom.alpha=n<Wu?.45+.55*Math.cos(n*Math.PI*2/1.6)**2:1}this.placeMarks(t)}placeMarks(e){for(let t of this.markSpots){let n=this.toWorld(t.x,t.y);t.node.position.set(...e.worldToScreen(n[0],n[1])),t.node.rotation=-e.turn}}setNpcs(e){JSON.stringify(e)!==JSON.stringify(this.npcs)&&(this.npcs=e,this.drawMarks())}npcSpot(e){if(e.at)return this.toGrid(e.at[0],e.at[1]);let t=this.shown.levels[e.level],n=t?.rooms.reduce((e,t)=>t.squares>e.squares&&t.kind!==`floor`?t:e,t.rooms[0]);return n?[n.center[0],n.center[1]+1.2]:[this.shown.nx/2,this.shown.ny/2]}drawMarks(){if(this.marks.removeChildren().forEach(e=>e.destroy({children:!0})),this.markSpots=[],!this.marks.visible)return;let t=new Xt({fontFamily:[`Palatino Linotype`,`Georgia`,`serif`],fontSize:12,fontWeight:`bold`,fill:`#fde68a`,stroke:{color:`#2a1f14`,width:3,join:`round`}}),n=this.npcs.filter(e=>e.level===this.level),r=new Map;for(let e of n){let[n,i]=this.npcSpot(e),a=`${Math.round(n)},${Math.round(i)}`,o=r.get(a)??0;r.set(a,o+1);let s=new k,c=new V().circle(0,0,7).fill(11817737).stroke({width:2,color:16639626}).moveTo(-2.5,-1).lineTo(0,-4).lineTo(2.5,-1).stroke({width:1.5,color:16639626}),l=new sn({text:e.name,style:t,anchor:{x:.5,y:0},resolution:2});l.position.set(0,8),s.addChild(c,l),this.marks.addChild(s),this.markSpots.push({node:s,x:n+o*1.2,y:i})}if(e.notesOn)for(let t of e.notes){if(t.site!==this.shown.id||t.level!==this.level)continue;let e=Xu(t.glyph);this.marks.addChild(e),this.markSpots.push({node:e,x:t.at[0],y:t.at[1],note:t.id})}}drawNotes(){this.drawMarks(),this.cam&&this.placeMarks(this.cam)}noteAt(e,t){if(!this.cam||!this.marks.visible||!this.container.visible)return null;let[n,r]=this.cam.worldToScreen(e,t),i=null,a=14;for(let e of this.markSpots){if(!e.note)continue;let t=Math.hypot(e.node.position.x-n,e.node.position.y-r);t<a&&([i,a]=[e.note,t])}return i}drawPicked(){let t=this.pickedRoom.clear();this.pickedName.removeChildren().forEach(e=>e.destroy()),[this.pickedSpot,this.pickedRi]=[null,-1];let n=/^r:(.+):(\d+):(\d+)$/.exec(e.picked??``);if(!n||n[1]!==this.shown.id||Number(n[2])!==this.level||this.peek||this.ghost||this.style.player)return;let r=Number(n[3]),{nx:i,ny:a}=this.shown,o=this.shown.levels[this.level],s=o?.cells;if(!s||!o.rooms[r])return;let c=(e,t)=>e>=0&&t>=0&&e<i&&t<a&&s[t*i+e]===r,l=null;for(let e=0;e<a;e++)for(let n=0;n<i;n++)c(n,e)&&(t.rect(n,e,1,1),l??=[n+.5,e+.5]);t.fill({color:16105546,alpha:.2});let u=()=>{for(let e=0;e<a;e++)for(let n=0;n<i;n++)c(n,e)&&(c(n,e-1)||t.moveTo(n,e).lineTo(n+1,e),c(n,e+1)||t.moveTo(n,e+1).lineTo(n+1,e+1),c(n-1,e)||t.moveTo(n,e).lineTo(n,e+1),c(n+1,e)||t.moveTo(n+1,e).lineTo(n+1,e+1))};if(u(),t.stroke({width:.42,color:2760468,alpha:.6,cap:`square`}),u(),t.stroke({width:.22,color:16172115,cap:`square`}),!l)return;let d=o.rooms[r].center;this.pickedSpot=c(Math.floor(d[0]),Math.floor(d[1]))?[d[0],d[1]]:l,this.pickedRi=r;let f=new Xt({fontFamily:[`Palatino Linotype`,`Georgia`,`serif`],fontSize:14,fontStyle:`italic`,fontWeight:`bold`,fill:`#fcd56a`,stroke:{color:`#2a1f14`,width:4,join:`round`}});this.pickedName.addChild(new sn({text:this.roomName(this.level,r),style:f,anchor:.5,resolution:2}))}toWorld(e,t){let n=this.shown;return[n.origin[0]+(n.axis[0]*e+n.across[0]*t)*5,n.origin[1]+(n.axis[1]*e+n.across[1]*t)*5]}toGrid(e,t){let n=this.shown,r=e-n.origin[0],i=t-n.origin[1];return[(r*n.axis[0]+i*n.axis[1])/5,(r*n.across[0]+i*n.across[1])/5]}inspect(e,t){let n=this.shown,r=n.levels[this.level];if(!r)return null;let[i,a]=this.toGrid(e,t),o=Math.floor(i),s=Math.floor(a);if(o<0||s<0||o>=n.nx||s>=n.ny)return null;let c=r.cells[s*n.nx+o];if(c<0||!r.rooms[c])return null;let l=o>=n.stairs[0]&&o<n.stairs[0]+n.stairs[2]&&s>=n.stairs[1]&&s<n.stairs[1]+n.stairs[3],u=is(r,o,s),d=null;if(u){let e=r.links?.some(e=>e.x===o&&e.y===s)||[`exit`,`outfall`,`up`,`down`].includes(u.kind),t=[u.blocks_move?`blocks movement`:`passable`,u.height_ft>=5?`${u.height_ft} ft tall`:``,u.hazard??``,e?`double-click to follow`:``].filter(Boolean).join(` · `);d={name:this.itemName(u),cover:es[u.cover],notes:t}}else l&&(d={name:`stairs`,cover:es[0],notes:`difficult terrain`});let f=ti(r,n.nx,n.ny,o,s);f&&(d=d?{...d,cover:`${d.cover}; ${f.cover}`,notes:[d.notes,f.note].filter(Boolean).join(` · `)}:{name:`lip`,cover:f.cover,notes:f.note});let p=r.elevation_ft+ei(r,n.nx,n.ny,o,s);return{elevationFt:Math.round(p-this.sea),tier:Math.floor((p-this.sea)/5),surface:`${this.roomName(this.level,c)} (${this.levelName(this.level)})`,object:d}}dead=!1;destroy(){this.dead=!0,this.container.destroy({children:!0}),this.freeUnder(),this.freeYard()}freeYard(){this.terrace?.free(),this.terrace=null,this.yard&&=(this.yard.shader.destroy(),this.yard.geometry.destroy(),null)}freeUnder(){this.under&&=(this.under.shader.destroy(),this.under.sources.forEach(e=>e.destroy()),null)}drawUnderground(e){let t=this.shown,{nx:n,ny:r}=t;this.freeUnder();let a=this.fields.get(this.level);a||this.fields.set(this.level,a=al(t,this.level));let{w:o,h:s,pad:c,data:l,cells:u,liquidKind:d,shapes:p,shapeCount:m,cave:g,caverns:_,mat:v,terrain:y,dist:b,lift:x}=a,S=Lc.has(t.function),C=new i({resource:l,width:o,height:s,format:`rgba8unorm`,alphaMode:`no-premultiply-alpha`,scaleMode:S?`nearest`:`linear`,addressMode:`clamp-to-edge`}),w=new i({resource:u,width:n,height:r,format:`rgba8unorm`,alphaMode:`no-premultiply-alpha`,scaleMode:`nearest`}),T=new i({resource:p,width:Math.max(1,m),height:2,format:`rgba8unorm`,alphaMode:`no-premultiply-alpha`,scaleMode:`nearest`}),E=new i({resource:g??new Uint8Array(4),width:g?n*4:1,height:g?r*4:1,format:`rgba8unorm`,alphaMode:`no-premultiply-alpha`,scaleMode:`linear`,addressMode:`clamp-to-edge`}),D=new i({resource:y??new Uint8Array(4),width:y?n*4:1,height:y?r*4:1,format:`rgba8unorm`,alphaMode:`no-premultiply-alpha`,scaleMode:`linear`,addressMode:`clamp-to-edge`}),O=new i({resource:x?.data??new Uint8Array(4),width:x?n*x.res:1,height:x?r*x.res:1,format:`rgba8unorm`,alphaMode:`no-premultiply-alpha`,scaleMode:`linear`,addressMode:`clamp-to-edge`}),k=new i({resource:b,width:(n+8)*4,height:(r+8)*4,format:`r8unorm`,alphaMode:`no-premultiply-alpha`,scaleMode:`linear`,addressMode:`clamp-to-edge`}),A=this.tile?0:4,[j,M]=[-Math.SQRT1_2,-Math.SQRT1_2],N=yc(t.function,t.theme,t.look),P=new h({uTheme:{value:N.style,type:`f32`},uStone:{value:new Float32Array(N.stone),type:`vec3<f32>`},uCoping:{value:new Float32Array(N.coping),type:`vec3<f32>`},uRock:{value:new Float32Array(N.rock),type:`vec3<f32>`},uLook:{value:N.feel,type:`f32`},uTint:{value:new Float32Array(N.tint),type:`vec3<f32>`},uGrow:{value:A,type:`f32`},uN:{value:new Float32Array([n,r]),type:`vec2<f32>`},uPad:{value:c,type:`f32`},uLight:{value:new Float32Array([j*t.axis[0]+M*t.axis[1],j*t.across[0]+M*t.across[1]]),type:`vec2<f32>`},uTime:{value:0,type:`f32`},uRough:{value:Rc(t.function),type:`f32`},uSquare:{value:+!!S,type:`f32`},uLiquid:{value:d,type:`f32`},uGhost:{value:+!!this.ghost,type:`f32`},uGridAlpha:{value:e.natural?.2:.28,type:`f32`},uGrid:{value:+!!Hu,type:`f32`},uOrigin:{value:new Float32Array(this.tile?[Bu(t.origin[0]/5),Bu(t.origin[1]/5)]:[0,0]),type:`vec2<f32>`},uShapeCount:{value:m,type:`f32`},uCaverns:{value:+!!_,type:`f32`},uMat:{value:+!!v,type:`f32`},uHasTerrain:{value:+!!y,type:`f32`},uHasLift:{value:+!!x,type:`f32`}}),F=new f({glProgram:ts,resources:{uField:C,uCells:w,uShapes:T,uCave:E,uTerrain:D,uLift:O,uDist:k,uNoise:Js(),under:P}}),ee=new it({geometry:Iu(),shader:F});ee.position.set(-A,-A),ee.scale.set(n+2*A,r+2*A),this.plan.addChild(ee),this.under={uniforms:P,sources:[C,w,T,E,D,O,k],shader:F,mesh:ee,level:this.level}}draw(){let t=this.shown,n=t.levels[this.level],r=this.underground&&this.under&&this.under.level===this.level?this.under.mesh:null;for(let e of this.plan.removeChildren())e!==r&&e.destroy();if(r&&this.plan.addChild(r),this.freeYard(),this.labels.removeChildren().forEach(e=>e.destroy()),this.labelSpots=[],this.drawMarks(),this.drawPicked(),this.underground&&!r&&this.drawUnderground(n),this.ghost)return;let i=new V;this.plan.addChild(i);let{nx:a,ny:o}=t,s=!this.underground&&n.rooms.some(e=>e.kind===`roof terrace`)?_u(t,n,this.cam?5*this.cam.ppf:16):null;this.terrace=s,s&&this.plan.addChildAt(s.mesh,0);let c=e=>s&&n.rooms[e].kind===`roof terrace`||n.rooms[e].kind===`inn yard`||n.rooms[e].kind===`dirt yard`?-1:n.rooms[e].kind===`stands`?gs(t.stone??0):cs(n.rooms[e].kind,n.z,n.natural,n.rooms[e].raise_ft),l=this.underground||s?null:Ao(t,this.level);this.underground||this.drawBelow(i,l);let u=!this.underground&&n.z===0?t.levels.find(e=>e.z===1):void 0;if(u){let r=(e,t,r)=>{if(e<0||t<0||e>=a||t>=o)return!1;let i=n.cells[t*a+e];return i>=0&&n.rooms[i].kind===r&&u.cells[t*a+e]>=0},s=!1;for(let e=0;e<o;e++)for(let t=0;t<a;t++)r(t,e,`dirt yard`)&&(i.rect(t,e,1,1),s=!0);s&&i.fill(9403487);let c=[],l=[];for(let e=0;e<o;e++)for(let t=0;t<a;t++){let r=n.cells[e*a+t];if(r<0||n.rooms[r].kind!==`inn yard`)continue;let i=c.length/2;c.push(t,e,t+1,e,t+1,e+1,t,e+1),l.push(i,i+1,i+2,i,i+2,i+3)}if(c.length){let n=e=>(e%512+512)%512,r=new b({attributes:{aPosition:{buffer:new Float32Array(c),format:`float32x2`},aUV:{buffer:new Float32Array(c),format:`float32x2`}},indexBuffer:new Uint32Array(l)}),i=new h({uOff:{value:new Float32Array([n(t.origin[0]/5),n(t.origin[1]/5)]),type:`vec2<f32>`},uAxis:{value:new Float32Array(t.axis),type:`vec2<f32>`},uAcross:{value:new Float32Array(t.across),type:`vec2<f32>`},uPxPerSq:{value:this.cam?5*this.cam.ppf:16,type:`f32`},uStone:{value:new Float32Array(Array.from(e.paving).slice(0,3)),type:`vec3<f32>`},uShade:{value:.6,type:`f32`},uGrid:{value:+!!Hu,type:`f32`}}),a=new f({glProgram:ns,resources:{uNoise:Js(),yard:i}}),o=new it({geometry:r,shader:a});this.plan.addChildAt(o,0),this.yard={uniforms:i,shader:a,geometry:r}}}let d=l?.real?l.parts:null,p=this.underground?null:ko(t,this.level);if(l){let e=yu[n.rooms.find(e=>Oo.has(e.kind))?.kind??``]??9325624;ao(i,l,n,c,vs,p?()=>Eu(i,p,jo(t,this.level)?.find((e,t)=>n.doors[t].kind===`front`)??null,e):void 0)}else if(!this.underground){for(let e=0;e<o;e++)for(let t=0;t<a;t++){let r=n.cells[e*a+t];r>=0&&c(r)>=0&&i.rect(t,e,1,1).fill(c(r))}for(let e=0;e<o;e++)for(let t=0;t<a;t++){let r=n.cells[e*a+t];if(r>=0&&c(r)>=0)for(let[n,a]of vs(t,e,c(r)))i.moveTo(n[0],n[1]).lineTo(a[0],a[1])}i.stroke({width:.03,color:0,alpha:.25});for(let e=0;e<o;e++)for(let t=0;t<a;t++){let r=n.cells[e*a+t];r>=0&&c(r)>=0&&i.rect(t,e,1,1)}i.stroke({width:.04,color:0,alpha:.35})}if(s){let[e,r]=[new V,new V];for(let t=0;t<n.cells.length;t++){let[r,i]=[t%a,Math.floor(t/a)];n.cells[t]>=0&&n.rooms[n.cells[t]].kind===`roof terrace`&&e.rect(r,i,1,1)}e.stroke({width:.04,color:0,alpha:.3}),r.poly(t.roof.outline.flat()).fill(16777215);for(let[e,t,n]of s.domes)r.circle(e,t,n).cut();e.mask=r,this.plan.addChildAt(r,1),this.plan.addChildAt(e,1)}if(!this.underground){t.stone&&Ds(i,n,a,o,d);let e=[];for(let t=0;t<o;t++)for(let r=0;r<a;r++){let s=n.cells[t*a+r];if(!(s<0||n.rooms[s].raise_ft<=0))for(let[c,l]of[[1,0],[-1,0],[0,1],[0,-1]]){let u=r+c>=0&&r+c<a&&t+l>=0&&t+l<o?n.cells[(t+l)*a+r+c]:-1;if(u>=0&&n.rooms[u].raise_ft<n.rooms[s].raise_ft){let[a,o,u,d]=c===1?[r+1,t,r+1,t+1]:c===-1?[r,t,r,t+1]:l===1?[r,t+1,r+1,t+1]:[r,t,r+1,t];i.moveTo(a,o).lineTo(u,d),n.rooms[s].kind===`stands`&&e.push([Math.min(a,u,a+c*.4),Math.min(o,d,o+l*.4),c?.4:1,l?.4:1])}}}i.stroke({width:.18,color:L});for(let[t,n,r,a]of e)i.rect(t,n,r,a).fill({color:0,alpha:.28});su(i,n,a,o,l)}let[m,g,_,v]=t.stairs,y=!!d&&[[m,g],[m+_,g],[m,g+v],[m+_,g+v]].some(e=>pa(e,d)<.224),x=n.rooms.some(e=>e.kind===`roof terrace`)&&!n.rooms.some(e=>e.kind===`landing`),S=e=>{if(n.rooms.some(e=>e.kind===`roof terrace`)){let n=_>=v,[r,i,a,o]=s&&t.roof&&x?de(t.roof.outline.flat(),t.stairs,.08,.26):[m,g,m+_,g+v],c=x?.12:0;x&&e.rect(r,i,a-r,o-i).fill(14859666).stroke({width:.05,color:L});let l=[r+c,i+c,a-c,o-c],u=oe(l);for(let[t,n,r,i,a]of u)e.rect(t,n,r-t,i-n).fill(a);for(let[t,r,i,a]of u.slice(0,-1))e.moveTo(t,r).lineTo(n?t:i,n?a:r);e.stroke({width:.035,color:2365970,alpha:.75}),e.rect(l[0],l[1],l[2]-l[0],l[3]-l[1]).stroke({width:.04,color:L});let[d,f]=[(r+a)/2,(i+o)/2],p=(n?a-r:o-i)*.3,h=(e,t)=>n?[d-e,f+t]:[d+t,f-e];e.moveTo(...h(-p,0)).lineTo(...h(p,0)).moveTo(...h(p-.2,.15)).lineTo(...h(p,0)).lineTo(...h(p-.2,-.15)),e.stroke({width:.07,color:15918792});return}e.rect(m,g,_,v).fill(8022616);let r=_>=v,i=Math.max(_,v)*3;for(let t=1;t<i;t++){let n=t/i;r?e.moveTo(m+n*_,g).lineTo(m+n*_,g+v):e.moveTo(m,g+n*v).lineTo(m+_,g+n*v)}e.stroke({width:.05,color:L,alpha:.7}),e.rect(m,g,_,v).stroke({width:.08,color:L});let a=this.level+1<t.levels.length&&t.levels[this.level+1].has_stairs,o=this.level>0&&t.levels[this.level-1].has_stairs,c=t=>{let n=m+_/2,i=g+v/2,s=(r?_:v)*.35,[c,l]=r?[t,0]:[0,t],u=a&&o?t===1?.18:-.18:0,[d,f]=r?[0,u]:[u,0];e.moveTo(n-c*s+d,i-l*s+f).lineTo(n+c*s+d,i+l*s+f),e.moveTo(n+c*s+d,i+l*s+f).lineTo(n+c*(s-.25)-l*.18+d,i+l*(s-.25)+c*.18+f),e.moveTo(n+c*s+d,i+l*s+f).lineTo(n+c*(s-.25)+l*.18+d,i+l*(s-.25)-c*.18+f)};a&&c(1),o&&c(-1),e.stroke({width:.09,color:15918792})};this.underground||Jl(i,t,this.level),n.has_stairs&&!y&&S(i),this.underground||iu(i,t,this.level);let C=e.renderer?$i.for(e.renderer):null,w=new k;for(let e of this.underground?[Jo]:[qo,Jo])for(let t of n.furniture)e.has(t.kind)&&this.drawTerrain(i,t);if(!this.underground)for(let e of n.furniture)e.kind===`platform`&&Es(i,e,this.light);for(let e of[...n.furniture].sort((e,t)=>+Ke.has(t.kind)-Ke.has(e.kind))){if(!this.drawnAsItem(e)||s?.own(e))continue;if(e.sprite&&C){let t=this.pictureOf(e);t?w.addChild(t):this.drawItem(i,e);continue}if(!C){this.drawItem(i,e);continue}let r=C.get(this.itemKey(e),t=>this.drawItem(t,e),[e.x,e.y]);if(!r)continue;let[o,c]=s&&n.rooms[n.cells[e.y*a+e.x]]?.kind===`roof terrace`?ye(t.roof.outline.flat(),e):[e.x,e.y];w.addChild(this.itemSprite(o===e.x&&c===e.y?e:{...e,x:o,y:c},r))}if(C){if(C.flush(),this.plan.addChild(w),d){let e=new V;for(let t of d)e.poly(t.flatMap(e=>e)).fill(16777215);this.plan.addChild(e),w.mask=e}i=new V,this.plan.addChild(i)}else w.destroy();let T=jo(t,this.level),E=this.wallColor=t.stone&&n.z>=0?Re(t.stone):ws(t.function),D=l&&n.z>=0?_o(l,n):[],O=null;if(this.underground){let e=Mo(n,a,o),r=t.function===`sewer`;for(let[t,n]of e)i.moveTo(t[0],t[1]).lineTo(n[0],n[1]);i.stroke({width:r?.42:.3,color:r?5591114:7301729,cap:`square`});for(let[t,n]of e)i.moveTo(t[0],t[1]).lineTo(n[0],n[1]);if(i.stroke({width:r?.12:.08,color:L,alpha:r?.9:.6,cap:`square`}),Lc.has(t.function)){if(n.rooms.some(e=>e.shape)){let{index:e}=wo(n,a,o),t=(t,r)=>t>=0&&r>=0&&t<a&&r<o&&n.cells[r*a+t]>=0&&To(e[r*a+t]),r=(e,t)=>e<0||t<0||e>=a||t>=o||n.cells[t*a+e]<0;for(let e=0;e<=o;e++)for(let n=0;n<=a;n++)n<a&&(t(n,e-1)&&r(n,e)||r(n,e-1)&&t(n,e))&&i.moveTo(n,e).lineTo(n+1,e),e<o&&(t(n-1,e)&&r(n,e)||r(n-1,e)&&t(n,e))&&i.moveTo(n,e).lineTo(n,e+1)}else for(let e of n.walls)e.exterior&&i.moveTo(e.a[0],e.a[1]).lineTo(e.b[0],e.b[1]);i.stroke({width:.08,color:L,alpha:.85,cap:`square`,join:`miter`})}}else if(l&&T){let e=mo(l),r=e=>this.style.player&&n.doors[e].kind===`secret`&&!!this.style.doors&&!this.style.doors(Ze(t.id,this.level),e).found&&!this.style.doors(Ze(t.id,this.level),e).open,s=T.map((e,t)=>r(t)?{...e,inner:void 0,outer:void 0,threshold:void 0}:e),u=bo(l,n,s,D),[d,f]=[n.roof&&!l.disc?.45:.28,p?0:.45];so(i,e,`ink`,L),u.paint(i,d,f,L),so(i,e,`tone`,E),u.paint(i,d-oo*2,f-oo*2,E,oo);let m=u.kept;p&&Ou(i,p,s.filter(e=>e.out&&e.outer)),O=l.real?m.filter(e=>{let[t,r]=[(e.a[0]+e.b[0])/2-e.out[0]*(J+.4),(e.a[1]+e.b[1])/2-e.out[1]*(J+.4)],[i,s]=[Math.floor(t),Math.floor(r)],c=i>=0&&s>=0&&i<a&&s<o?n.cells[s*a+i]:-1;return c>=0&&ys.has(n.rooms[c].kind)}):null,!l.real&&!l.disc&&$u(i,n.walls.filter(e=>e.exterior),()=>.45,E);for(let e of s)e.threshold&&e.room!==void 0&&Co(i,e.threshold,c(e.room),L,l.disc?.c);for(let e of D)e.splay&&Co(i,e.splay,c(e.room),L)}else s?$u(i,gu(n,a),()=>.26,ds):$u(i,n.walls.filter(e=>!e.rail&&!e.arcade),e=>e.exterior||n.roof?.45:.28,E);if(this.underground||lu(i,n,a,o,l),this.underground||uu(i,n,a,o,!!l?.real),this.underground||pu(i,n,a,o),n.has_stairs&&y&&S(i),O?.length){let e=.75;for(let t of O){let n=Math.hypot(t.b[0]-t.a[0],t.b[1]-t.a[1]),[r,a]=[(t.b[0]-t.a[0])/n,(t.b[1]-t.a[1])/n];for(;e<n;e+=1){let[n,o]=[t.a[0]+r*e,t.a[1]+a*e],s=(e,[t,n])=>[-1,1].flatMap(r=>[-1,1].map(i=>[e[0]+t*.22*r-n*.22*i,e[1]+n*.22*r+t*.22*i])),c=(e,t)=>s(e,t).every(e=>pa(e,l.parts)>=-J-.001),u=[la([n,o],l.parts),[r,a]].map(e=>({t:e,at:Ca([n,o],e,.22,.22,l.parts)})).find(e=>Math.hypot(e.at[0]-n,e.at[1]-o)<=.2&&c(e.at,e.t));if(!u)continue;let[d,f]=u.at,[p,m]=u.t;i.poly([d-p*.22-m*.22,f-m*.22+p*.22,d+p*.22-m*.22,f+m*.22+p*.22,d+p*.22+m*.22,f+m*.22-p*.22,d-p*.22+m*.22,f-m*.22-p*.22])}e-=n}i.fill(Zu).stroke({width:.025,color:L,join:`miter`})}else if(n.roof&&l?.disc){let{c:e,r:t}=l.disc,[n,r]=[t-.47,t-.03],a=Math.round(Math.PI*2*t);for(let t=0;t<a;t++){let o=(t+.5)/a*Math.PI*2,[s,c]=[Math.cos(o),Math.sin(o)];i.poly([[n,-.22],[r,-.22],[r,.22],[n,.22]].flatMap(([t,n])=>[e[0]+s*t-c*n,e[1]+c*t+s*n]))}i.fill(Zu).stroke({width:.025,color:L,join:`miter`})}else if(n.roof&&!n.rooms.some(e=>e.kind===`roof terrace`)&&!ru(n)){for(let e of n.walls){if(!e.exterior)continue;let t=Math.abs(e.b[0]-e.a[0])+Math.abs(e.b[1]-e.a[1]),n=Math.sign(e.b[0]-e.a[0]),r=Math.sign(e.b[1]-e.a[1]);for(let a=.25;a<t;a+=1){let t=e.a[0]+n*a,o=e.a[1]+r*a;i.rect(t-.22+n*.12,o-.22+r*.12,.44,.44)}}i.fill(Zu).stroke({width:.025,color:L,join:`miter`})}if(this.underground||au(i,t,this.level,T),this.underground)for(let e of n.furniture)e.kind!==`niche`||e.sprite||this.wallAnchor(e)||!this.rockBehind(e)||R().nicheMouth(i,e,this.light,this.propWall(e));if(n.z>=0){let e=l?D.map(e=>[e.at,e.tangent]):n.windows.map(([e,t,n,r])=>[[(e+n)/2,(t+r)/2],e===n?[0,1]:[1,0]]);l?.disc?So(i,D,l.disc,Zu,Qu):ed(i,e)}let A=this.style.doors,j=Ze(t.id,this.level),M=n.doors.map((e,t)=>T?{...e,a:T[t].a,b:T[t].b}:e);M.forEach((e,t)=>{A&&e.kind!==`arch`&&this.drawPlayDoor(i,e,A(j,t),!!T?.[t].moved,this.underground?T?.[t].threshold:void 0)});for(let[e,t]of(A?[]:M).entries()){if(t.kind===`arch`)continue;if(t.kind===`portcullis`){this.drawPortcullis(i,t,!1);continue}if(t.kind===`secret`){let[e,n]=t.a,[r,a]=t.b;for(let t=0;t<1;t+=.34)i.moveTo(e+(r-e)*t,n+(a-n)*t).lineTo(e+(r-e)*(t+.18),n+(a-n)*(t+.18));i.stroke({width:.14,color:9647082,alpha:.85});continue}if(t.kind===`front`&&p){ku(i,t,!1,p);continue}let n=t.kind===`front`?5913114:8017200;if(T?.[e].moved){let e=Math.hypot(t.b[0]-t.a[0],t.b[1]-t.a[1]),[r,a]=[(t.b[0]-t.a[0])/e,(t.b[1]-t.a[1])/e],[o,s]=this.underground?[a,-r]:[-a,r],c=Math.atan2(s,o);this.doorLine(i,t).stroke({width:.12,color:n}),i.moveTo(t.a[0],t.a[1]).lineTo(t.a[0]+(o*.9+r*.1)*e,t.a[1]+(s*.9+a*.1)*e).stroke({width:.1,color:n}),i.arc(t.a[0],t.a[1],.9*e,c-.2,c).stroke({width:.03,color:L,alpha:.5});continue}let[r,a]=t.a,[o,c]=t.b;if(s){let[e,t]=[(o-r)*.16,(c-a)*.16];i.moveTo(r+e,a+t).lineTo(o-e,c-t).stroke({width:.2,color:L}).moveTo(r+e*1.2,a+t*1.2).lineTo(o-e*1.2,c-t*1.2).stroke({width:.12,color:n});continue}let l=r===o,u=l?r+.9:r+.1,d=l?a+.1:a+.9;i.moveTo(r,a).lineTo(o,c).stroke({width:.12,color:n}),i.moveTo(r,a).lineTo(u,d).stroke({width:.1,color:n}),i.arc(r,a,.9,l?0:Math.PI/2-.2,l?.2:Math.PI/2).stroke({width:.03,color:L,alpha:.5})}this.style.player||M.forEach((e,t)=>{if(!e.lock)return;let n=A?A(j,t):null;n?.open||Zo(i,(e.a[0]+e.b[0])/2,(e.a[1]+e.b[1])/2,Go(e.lock),!!n?.unlocked)});let N=!this.style.player||!this.style.roomNames||this.style.roomNames(),P=e.roomStyle??=new Xt({fontFamily:[`Palatino Linotype`,`Georgia`,`serif`],fontSize:13,fontStyle:`italic`,fill:`#fbf4e2`,align:`center`,lineHeight:14,stroke:{color:`#2a1f14`,width:4,join:`round`}});n.rooms.forEach((e,t)=>{if(!N)return;let r=Math.floor(e.center[0]),i=Math.floor(e.center[1]);if(e.squares<4||!this.underground&&n.cells[i*a+r]!==t||e.kind===`floor`||e.kind===`open to below`||e.kind===`roof`||e.kind===`junction`&&e.squares<=9||e.kind===`lamp room`||this.tile&&(e.kind===`sewer tunnel`||e.kind===`service passage`))return;let o=new sn({text:this.roomName(this.level,t),style:P,anchor:.5,resolution:2});this.labels.addChild(o);let s=Oo.has(e.kind)?.5*Math.sqrt(e.squares/Math.PI)+.5:0,[c,l]=s?[e.center[0],e.center[1]+s]:this.clearSpot(n,t,n.cells[i*a+r]===t?e.center:this.nearestIn(n,t,e.center));this.labelSpots.push({text:o,x:c,y:l,min:Math.sqrt(e.squares),ri:t})}),this.wayLabels(n)}static roomStyle=null;nearestIn(e,t,[n,r]){let{nx:i,ny:a}=this.shown,[o,s]=[Math.floor(n),Math.floor(r)],c=[n,r],l=1/0;for(let u=0;u<=Math.max(i,a)&&u-1<l;u++)for(let d=Math.max(0,s-u);d<=Math.min(a-1,s+u);d++){let a=Math.abs(d-s)===u?1:2*u;for(let s=o-u;s<=o+u;s+=a||1){if(s<0||s>=i||e.cells[d*i+s]!==t)continue;let a=Math.hypot(s+.5-n,d+.5-r);a<l&&([l,c]=[a,[s+.5,d+.5]])}}return c}clearSpot(e,t,[n,r]){let{nx:i,ny:a,stairs:o}=this.shown,s=(n,r)=>n>=0&&r>=0&&n<i&&r<a&&e.cells[Math.floor(r)*i+Math.floor(n)]===t,c=(t,n)=>e.has_stairs&&t>o[0]-.3&&t<o[0]+o[2]+.3&&n>o[1]-.3&&n<o[1]+o[3]+.3,l=e.furniture.filter(e=>e.x<n+3.3&&e.x+e.w>n-3.3&&e.y<r+3.3&&e.y+e.h>r-3.3),u=(e,t)=>c(e,t)||l.some(n=>e>n.x-.2&&e<n.x+n.w+.2&&t>n.y-.2&&t<n.y+n.h+.2),[d,f]=Math.abs(this.shown.axis[0])>=Math.abs(this.shown.axis[1])?[1,0]:[0,1],p=[n,r],m=1/0;for(let e=-4;e<=4;e++)for(let t=-4;t<=4;t++){let[i,a]=[n+t/2,r+e/2],o=Math.hypot(t,e)*.4;if(!(o>=m)){for(let e of[-.8,.8])s(i+f*e,a+d*e)||(o+=2);for(let e of[-1,0,1]){let[t,n]=[i+d*e,a+f*e];s(t,n)?u(t,n)&&(o+=1):o+=e?2:100}o<m&&([m,p]=[o,[i,a]])}}return p}drawBelow(t,n){let r=this.shown,i=r.levels[this.level],{nx:a,ny:o}=r,s=(e,t)=>e.cells[t]>=0&&e.rooms[e.cells[t]].kind===`open to below`,c=new Int16Array(a*o).fill(-1),l=!1;for(let e=0;e<a*o;e++)if(s(i,e)){for(let t=this.level-1;t>=0&&!(r.levels[t].cells[e]<0);t--)if(!s(r.levels[t],e)){c[e]=t,l=!0;break}}if(!l)return;let u=new k;this.plan.addChildAt(u,this.plan.getChildIndex(t)+1);let d=new V;u.addChild(d);let f=ou(i,n),p=e=>{for(let t of f.values())e.poly(t.flatMap(e=>e));for(let t=0;t<a*o;t++)c[t]>=0&&!f.has(i.cells[t])&&e.rect(t%a,Math.floor(t/a),1,1)},m=new V,h=e=>{let t=c[e];if(t<0)return null;let n=r.levels[t],i=n.cells[e],a=cs(n.rooms[i].kind,n.z,n.natural,n.rooms[i].raise_ft);return a<0?10327948:a},g=new Map;for(let e=0;e<a*o;e++){let t=h(e);if(t!==null){g.set(e,t);continue}if(!f.size)continue;let[n,r]=[e%a,Math.floor(e/a)];for(let[t,s]of[[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]]){let c=(r+s)*a+n+t,l=n+t>=0&&r+s>=0&&n+t<a&&r+s<o&&f.has(i.cells[c])?h(c):null;if(l!==null){g.set(e,l);break}}}for(let[e,t]of g)d.rect(e%a,Math.floor(e/a),1,1).fill(t);p(m),m.fill(16777215);for(let[e,t]of g)for(let[n,r]of vs(e%a,Math.floor(e/a),t))d.moveTo(n[0],n[1]).lineTo(r[0],r[1]);d.stroke({width:.03,color:0,alpha:.25});let _=e.renderer?$i.for(e.renderer):null,v=new k,y=new Set;for(let e=0;e<a*o;e++)c[e]>=0&&y.add(c[e]);let b=this.level;for(let e of y){this.level=e;for(let t of r.levels[e].furniture){let n=!1;for(let r=t.y;r<t.y+t.h&&!n;r++)for(let i=t.x;i<t.x+t.w&&!n;i++)n=i<a&&r<o&&c[r*a+i]===e;if(!n||this.style.player&&(this.hiddenHazard(t,e)||t.kind===`key`))continue;if(!_||t.sprite){this.drawItem(d,t);continue}let r=_.get(this.itemKey(t),e=>this.drawItem(e,t),[t.x,t.y]);r&&v.addChild(this.itemSprite(t,r))}}this.level=b,_?.flush(),u.addChild(v),u.addChild(m),u.mask=m;let x=new V;p(x),x.fill({color:1709586,alpha:.42}),u.addChild(x)}doorLine(e,t){let n=this.underground?null:Ao(this.shown,this.level)?.disc,[r,...i]=n?xo(n.c,t.a,t.b):[t.a,t.b];e.moveTo(r[0],r[1]);for(let t of i)e.lineTo(t[0],t[1]);return e}drawPlayDoor(e,t,n,r=!1,i){if(t.kind===`portcullis`)return this.drawPortcullis(e,t,!!n.open);let a=t.kind===`front`?ko(this.shown,this.level):null;if(a)return ku(e,t,!!n.open,a);let[o,s]=t.a,[c,l]=t.b,u=t.kind===`secret`;if(u&&!n.found&&!n.open){if(this.style.player){if(r)return;this.underground?(e.moveTo(o,s).lineTo(c,l).stroke({width:.3,color:7301729,cap:`square`}),e.moveTo(o,s).lineTo(c,l).stroke({width:.08,color:L,alpha:.6,cap:`square`})):$u(e,[t],()=>.28,this.wallColor);return}for(let t=0;t<1;t+=.34)e.moveTo(o+(c-o)*t,s+(l-s)*t).lineTo(o+(c-o)*(t+.18),s+(l-s)*(t+.18));e.stroke({width:.14,color:9647082,alpha:.85});return}let d=u?7032698:t.kind===`front`?5913114:8017200;if(u&&i&&Co(e,i,8222570,L),!n.open){let n=r?()=>this.doorLine(e,t):()=>e.moveTo(o,s).lineTo(c,l);n().stroke({width:.26,color:L,cap:`butt`}),n().stroke({width:.16,color:d,cap:`butt`});return}let f=Math.atan2(l-s,c-o),p=f+((r?this.underground:o===c)?-Math.PI:Math.PI)/2,m=Math.hypot(c-o,l-s)*.95;e.moveTo(o,s).lineTo(o+Math.cos(p)*m,s+Math.sin(p)*m).stroke({width:.12,color:d}),e.arc(o,s,m,Math.min(p,f),Math.max(p,f)).stroke({width:.03,color:L,alpha:.5})}drawPortcullis(e,t,n){let[r,i]=t.a,a=Math.hypot(t.b[0]-r,t.b[1]-i);if(a<1e-6)return;let[o,s]=[(t.b[0]-r)/a,(t.b[1]-i)/a],c=-s*this.light[0]+o*this.light[1]>0?-1:1,[l,u]=[-s*c,o*c],d=(e,t)=>[r+o*e+l*t,i+s*e+u*t],f=(e,t,n,r)=>[...d(e,n),...d(t,n),...d(t,r),...d(e,r)],p=Math.max(4,Math.round(a*5)),m=Array.from({length:p},(e,t)=>.06+(a-.12)*(t+.5)/p);if(n){let t=f(.1,a-.1,-.045,.045);e.poly(t).fill(788743).stroke({width:.03,color:L,join:`miter`});let n=Math.max(3,Math.min(4,Math.round(a*3.2))),r=Array.from({length:n},(e,t)=>.2+(a-.4)*(t+.5)/n);for(let t of r)e.moveTo(...d(t,-.035)).lineTo(...d(t,.035));e.stroke({width:.05,color:Xo[1],cap:`butt`});for(let[t,n]of[[-.07,.07],[a-.07,a+.07]])e.poly(f(t,n,-.17,.17)).fill(10787978).stroke({width:.045,color:L,join:`miter`}),e.poly(f(t+.035,n-.035,-.12,.12)).fill(12761768);return}e.poly(f(-.06,.08,-.16,.16)).fill({color:L,alpha:.9}),e.poly(f(a-.08,a+.06,-.16,.16)).fill({color:L,alpha:.9}),e.poly(f(0,a,-.18,.3)).fill({color:1840915,alpha:.55});let h=(t,n)=>{for(let t of m)e.moveTo(...d(t,-.21)).lineTo(...d(t,.18));e.stroke({width:t,color:n,cap:`butt`})},g=(t,n)=>{for(let t of[-.12,.08])e.moveTo(...d(0,t)).lineTo(...d(a,t));e.stroke({width:t,color:n,cap:`butt`})};h(.1,L),g(.1,L),h(.055,Xo[1]),g(.058,Xo[0]);for(let t of[-.12,.08])e.moveTo(...d(.03,t-.014)).lineTo(...d(a-.03,t-.014));e.stroke({width:.016,color:Xo[2],alpha:.9});for(let t of m)e.moveTo(...d(t-.014,-.19)).lineTo(...d(t-.014,.16));e.stroke({width:.012,color:Xo[2],alpha:.7});for(let t of m)e.poly([...d(t-.05,.17),...d(t+.05,.17),...d(t,.32)]);e.fill(Xo[1]).stroke({width:.018,color:L,join:`miter`});for(let t of m)e.circle(...d(t,-.12),.022);e.fill(Xo[2])}autoBack(e){let t={...e,back:void 0},n=this.sharedKind(e.kind);return n?le.has(n)?Bo(this.backSide({...t,kind:n})):null:td(e)?Bo(this.propWall(t)):Po.has(e.kind)?Bo(this.backWall(t)):null}setGhost(t,n=`ok`){let r=t?`${this.itemKey(t)}|${t.x},${t.y}|${t.sprite??0}|${t.back??``}|${n}`:``;if(r===this.ghostKey||(this.ghostKey=r,this.ghostLayer.removeChildren().forEach(e=>e.destroy()),!t))return;let i=e.renderer?$i.for(e.renderer):null,a=t.sprite&&i?this.pictureOf(t):null;if(t.sprite&&i&&!a&&(this.ghostKey=``),!a&&i){let e=i.get(this.itemKey(t),e=>this.drawItem(e,t),[t.x,t.y]);i.flush(),e&&(a=this.itemSprite(t,e))}if(!a){let e=new V;this.drawItem(e,t),a=e}a.tint=n===`bad`?16743018:n===`doorway`?16761962:16777215,a.alpha=n===`ok`?.85:.75,this.ghostLayer.addChild(a)}static thumbs(t,n){let r=new e({id:t?`u:thumbs`:`b:thumbs`,settlement:0,building:0,name:null,function:t?`dungeon`:`house`,origin:[0,0],axis:[1,0],across:[0,1],nx:1,ny:1,levels:[{z:-1,name:``,elevation_ft:0,cells:[0],rooms:[{kind:` `,squares:1,raise_ft:0,center:[.5,.5]}],walls:[],doors:[],windows:[],furniture:[],roof:!1,has_stairs:!1,natural:!1}],entry_level:0,stairs:[0,0,0,0]},0,!1,!0),i=e.renderer?$i.for(e.renderer):null,a=[];for(let{kind:e,w:t,h:s,key:c}of n){let n={kind:e,name:e,x:0,y:0,w:t,h:s,cover:0,blocks_move:!1,height_ft:3,back:2},l=new k,u=i?.get(r.itemKey(n),e=>r.drawItem(e,n));if(u){let e=new o(u.texture);e.position.set(u.x,u.y),e.scale.set(1/64),l.addChild(e)}else{let e=new V;r.drawItem(e,n),l.addChild(e)}a.push({key:c??e,node:l})}return i?.flush(),r.destroy(),a}static sheet(t,n){let r=e.renderer;return r?Zs(r,`${t?`u`:`b`}:${n.map(e=>`${e.kind}:${e.w}x${e.h}`).join(`|`)}`,()=>Ys(r,e.thumbs(t,n))):null}itemName(e){return e.sprite&&this.shown.sprites?.[e.sprite-1]?.name||e.name}pictureOf(e){let t=this.shown.sprites?.[(e.sprite??0)-1]?.asset;if(!t)return null;let n=Bs(t);if(!n){let e=Rs(n=>{n===t&&(e(),this.dead||this.draw())});return null}let r=zo(e)?e.back:0,[i,a]=r%2?[n.height,n.width]:[n.width,n.height],s=new o(n),c=Math.min(e.w/Math.max(1,i),e.h/Math.max(1,a));return s.anchor.set(.5),s.scale.set(c),s.rotation=r*Math.PI/2,s.position.set(e.x+e.w/2,e.y+e.h/2),s}sharedKind(e){return Ho(e,this.underground)}itemSprite(e,t){let n=new o(t.texture);n.scale.set(1/64);let r=this.wallAnchor(e);return r?(n.pivot.set((e.w/2-t.x)*64,-t.y*64),n.position.set(r.x,r.y),n.rotation=r.angle):n.position.set(e.x+t.x,e.y+t.y),n}wallAnchor(t){if(!td(t)||!this.underground||!e.renderer||zo(t))return null;let n=this.shown.levels[this.level];if(n.paths?.length)return this.lineAnchor(t,n);if(t.kind===`niche`||this.tile||Lc.has(this.shown.function))return null;let r=this.roughAnchors(n),i=this.anchors.get(t);return i===void 0&&this.anchors.set(t,i=this.roughAnchor(t,n,r)),i}lineAnchor(e,t){let n=this.anchors.get(e);if(n!==void 0)return n;let{nx:r,ny:i}=this.shown,a=e.x<r&&e.y<i?t.cells[e.y*r+e.x]:-1,o=null;if(a>=0&&t.rooms[a].kind===`sewer tunnel`){let n=Pu.get(t);n||Pu.set(t,n=Hc(t,r,i));let a=Xc(t,r,i,n,e.x+e.w/2,e.y+e.h/2);a&&(o=this.turnedTo(a))}return this.anchors.set(e,o),o}turnedTo({x:e,y:t,dx:n,dy:r}){let i=Math.atan2(n,-r),a=Math.round(i/(Math.PI/8)),[o,s]=[Math.cos(a*Math.PI/8),Math.sin(a*Math.PI/8)],[c,l]=this.light;return{x:e,y:t,angle:i,step:(a%16+16)%16,light:[c*o+l*s,-c*s+l*o]}}roughAnchors(e){let t=this.rough.get(this.level);if(t&&t.n===e.furniture.length)return t;let n=this.shown,r=this.fields.get(this.level);r||this.fields.set(this.level,r=al(n,this.level));let i=e=>td(e)&&e.kind!==`niche`&&!zo(e),a={n:e.furniture.length,dist:fl(r,n.nx,n.ny,Rc(n.function)),taken:e.furniture.filter(e=>td(e)&&!i(e)).map(e=>[e.x+e.w/2,e.y+e.h/2]),solid:e.furniture.filter(e=>!td(e)&&!Io.has(e.kind)&&Ic[e.kind]===void 0),doors:e.doors.map(e=>[(e.a[0]+e.b[0])/2,(e.a[1]+e.b[1])/2])};this.rough.set(this.level,a);for(let t of e.furniture){if(!i(t))continue;let n=this.roughAnchor(t,e,a);this.anchors.set(t,n),a.taken.push(n?[n.x,n.y]:[t.x+t.w/2,t.y+t.h/2])}return a}roughAnchor(e,t,{dist:n,taken:r,solid:i,doors:a}){let{nx:o,ny:s}=this.shown,c=(e,t)=>{let[r,i]=[Math.floor(e),Math.floor(t)];return r>=0&&i>=0&&r<o&&i<s&&n.shaped[i*o+r]!==0},[l,u]=[e.x+e.w/2,e.y+e.h/2];if(c(l,u))return null;let d=(e,t,n)=>t>=e.x&&n>=e.y&&t<=e.x+e.w&&n<=e.y+e.h,f=_l(n,l,u,Au,ju,(e,t,n,o)=>{if(c(e,t))return 2;let[s,l]=[e-n*.4,t-o*.4];return r.some(([n,r])=>Math.hypot(n-e,r-t)<Mu)||a.some(([n,r])=>Math.hypot(n-e,r-t)<Nu)||i.some(n=>d(n,e,t)||d(n,s,l))?1:0});return f&&this.turnedTo(f)}propWall(e){return this.underground?this.wallSide(e):this.backSide(e)}lookOf(e){return e.variant===void 0?ss.has(e.kind)&&!this.underground?ae(this.shown.id):os(e.x,e.y,Se(e.kind)):e.variant}columnTones(){return R().columnTones(yc(this.shown.function,this.shown.theme).stone)}hallTone(e){if(this.underground||!he.has(e.kind))return;let t=this.shown,n=t.levels[this.level],[r,i]=[Math.floor(e.x+e.w/2),Math.floor(e.y+e.h/2)],a=n&&r>=0&&i>=0&&r<t.nx&&i<t.ny?n.cells[i*t.nx+r]:-1,o=a>=0?n.rooms[a]:void 0;return{floor:o?cs(o.kind,n.z,n.natural,o.raise_ft):void 0,house:ae(t.id)}}itemKey(e){if(e.kind===`link`)return`link:${e.variant??0}:${+!!this.linkUp(e)}:${this.light.map(e=>Math.round(e*100)).join(`,`)}`;if(this.isWay(e))return`way:${this.underground?`u`:`b`}:${e.kind}:${e.w}x${e.h}:${this.light.map(e=>Math.round(e*100)).join(`,`)}:${this.lookOf(e)}:q${this.wayTurn()}:${this.wayScale(e)}`;let t=`${e.kind}:${e.w}x${e.h}`,n=this.light.map(e=>Math.round(e*100)).join(`,`),r=this.sharedKind(e.kind);if(r){let i={...e,kind:r},a=le.has(r)?this.backSide(i).join(`,`):``,o=this.ringFit(e),s=o?`:y${[o.c[0]-e.x,o.c[1]-e.y,o.r].map(e=>e.toFixed(2)).join(`,`)}`:``,c=this.underground&&e.kind===`pillar`?`:s${this.columnTones().join(`,`)}`:``,l=this.hallTone(e),u=l?`:h${l.floor??``},${l.house}`:``;return`${this.underground?`u`:`b`}:${t}:${n}:${fe.has(r)?this.lookOf(e):0}:${a}${s}${c}${u}`}let i=this.wallAnchor(e),a=i?`t${i.step}`:td(e)?this.propWall(e).join(`,`):Po.has(e.kind)?this.backWall(e).join(`,`):``,o=Uo.has(e.kind)||ge.has(e.kind)||e.kind===`key`?this.lookOf(e):0,s=e.kind===`rail`||e.kind===`ore_cart`?`:r${this.railLinks(e)}`:``,c=e.kind===`niche`&&!i?`:k${this.rockBehind(e)}`:``,l=Lo.has(e.kind)?this.runOf(e):null;return`u:${t}:${n}:${a}:${o}${s}${c}${l?`:d${l.dir.map(e=>Math.round(e*16)).join(`,`)}`+(e.kind===`grille`?`:${(l.at[0]-e.x).toFixed(2)},${(l.at[1]-e.y).toFixed(2)}:${l.span.join(`,`)}`:``):``}`}runDir(e){return this.runOf(e).dir}runOf(e){let t=this.runs.get(e);if(t)return t;let n=this.shown.levels[this.level].paths??[],[r,i]=[e.x+.5,e.y+.5],a=[1,0],o=[r,i],s=1/0;for(let[e,t,c,l]of n){let[n,u]=[c-e,l-t],d=Math.max(n*n+u*u,1e-9),f=Math.max(0,Math.min(1,((r-e)*n+(i-t)*u)/d)),p=Math.hypot(r-e-f*n,i-t-f*u);if(p<s){s=p;let r=(n*.958+u*.287<0?-1:1)/Math.sqrt(d);a=[n*r,u*r],o=[e+f*n,t+f*u]}}let[c,l]=[Math.round(a[0]*16)/16,Math.round(a[1]*16)/16],u=Math.hypot(c,l)||1,d=[c/u,l/u];o=[Math.round(o[0]*20)/20,Math.round(o[1]*20)/20];let f=[.6,.6];if(e.kind===`grille`&&n.length){let e=this.fields.get(this.level);e||this.fields.set(this.level,e=al(this.shown,this.level));let t=e,n=(e,n)=>{let r=Math.max(0,Math.min(t.w-1,Math.floor((e+t.pad)*4))),i=Math.max(0,Math.min(t.h-1,Math.floor((n+t.pad)*4)));return t.data[(i*t.w+r)*4+1]>=128},r=e=>{let t=0;for(;t<2.5&&n(o[0]-d[1]*e*(t+.05),o[1]+d[0]*e*(t+.05));)t+=.05;return Math.max(.3,Math.round(t*10)/10)};f=[r(-1),r(1)]}let p={dir:d,at:o,span:f};return this.runs.set(e,p),p}railLinks(e){if(e.kind!==`rail`&&e.kind!==`ore_cart`)return 0;let{nx:t,ny:n}=this.shown,r=this.shown.levels[this.level],i=r?.furniture.includes(e)?r.furniture:this.shown.levels.find(t=>t.furniture.includes(e))?.furniture??[],a=cu.get(i);if(!a||a.n!==i.length){let e=new Map;for(let n of i)(n.kind===`rail`||n.kind===`ore_cart`)&&n.w===1&&n.h===1&&e.set(n.y*t+n.x,n.kind);a={n:i.length,at:e},cu.set(i,a)}let o=a.at,s=(e,r)=>e<0||r<0||e>=t||r>=n?void 0:o.get(r*t+e),c=[[0,-1],[1,0],[0,1],[-1,0]],l=(e,t)=>c.reduce((n,[r,i],a)=>s(e+r,t+i)===`rail`?n|1<<a:n,0),u=e=>!!(e&e-1);if(e.kind===`rail`){let t=l(e.x,e.y);return u(t)?t:c.reduce((t,[n,r],i)=>s(e.x+n,e.y+r)===`ore_cart`?t|1<<i:t,t)}return c.reduce((t,[n,r],i)=>s(e.x+n,e.y+r)===`rail`&&!u(l(e.x+n,e.y+r))?t|1<<i:t,0)}rockBehind(e){let[t,n]=this.wallSide(e);if(!t&&!n)return 0;let r=this.shown.levels[this.level],{nx:i,ny:a}=this.shown,o=0;for(;o<2;o++){let[s,c]=[e.x+t*(o+1),e.y+n*(o+1)];if(s>=0&&c>=0&&s<i&&c<a&&r.cells[c*i+s]>=0)break}return o}wallSide(e){let t=zo(e);if(t)return t;let n=this.shown.levels[this.level],{nx:r,ny:i}=this.shown;for(let[t,a]of[[0,-1],[-1,0],[1,0],[0,1]]){let[o,s]=[e.x+t,e.y+a];if(o<0||s<0||o>=r||s>=i||n.cells[s*r+o]<0)return[t,a]}return[0,0]}backSide(e){let t=zo(e);if(t)return t;let n=this.shown.levels[this.level],[r,i]=[e.x+e.w/2,e.y+e.h/2];if(e.kind===`booth_seat`){let t=n.furniture.find(t=>t.kind===`booth_table`&&Math.abs(t.x+t.w/2-r)+Math.abs(t.y+t.h/2-i)<=(t.w+e.w)/2+.01);if(t){let[e,n]=[t.x+t.w/2-r,t.y+t.h/2-i];return Math.abs(e)>Math.abs(n)?[-Math.sign(e),0]:[0,-Math.sign(n)]}let a=n.furniture.find(t=>t.kind===`booth_table`&&Math.abs(t.x+t.w/2-r)<=(t.w+e.w)/2+.01&&Math.abs(t.y+t.h/2-i)<=(t.h+e.h)/2+.01);if(a)return[-Math.sign(a.x+a.w/2-r),-Math.sign(a.y+a.h/2-i)]}if(e.kind===`pew`){let t=n.rooms[n.cells[e.y*this.shown.nx+e.x]],[a,o]=t?t.center:[r,i],s=null;for(let e of n.furniture)e.kind===`altar`&&(!s||Math.hypot(e.x-a,e.y-o)<Math.hypot(s.x-a,s.y-o))&&(s=e);let[c,l]=s?[s.x+s.w/2-a,s.y+s.h/2-o]:[0,0];return e.w>=e.h?[0,l>.5?-1:1]:[c>.5?-1:1,0]}return this.backWall(e,e.kind===`bed`||e.kind===`stable_stall`)}backWall(e,t=!1){let n=zo(e);if(n)return n;let r=this.shown.levels[this.level],{nx:i,ny:a}=this.shown,o=t?e.h>e.w:e.w>e.h,s=t?e.w>e.h:e.h>e.w,c=o?[[0,-1],[0,1]]:s?[[-1,0],[1,0]]:[[0,-1],[-1,0],[1,0],[0,1]];for(let[t,n]of c){let o=t!==0,s=t<0?e.x:t>0?e.x+e.w:n<0?e.y:e.y+e.h,[c,l]=o?[e.y,e.y+e.h]:[e.x,e.x+e.w],u=r.walls.some(e=>{if(o?e.a[0]!==s||e.b[0]!==s:e.a[1]!==s||e.b[1]!==s)return!1;let[t,n]=o?[e.a[1],e.b[1]]:[e.a[0],e.b[0]];return Math.min(Math.max(t,n),l)-Math.max(Math.min(t,n),c)>.5}),d=!1;for(let s=c;s<l&&!d;s++){let[c,l]=o?[t<0?e.x-1:e.x+e.w,s]:[s,n<0?e.y-1:e.y+e.h];d=c<0||l<0||c>=i||l>=a||r.cells[l*i+c]<0}if(u||d)return[t,n]}return c[0]}drawTerrain(e,t){let{x:n,y:r,w:i,h:a,kind:o}=t;switch(o){case`water_shallow`:case`water_deep`:Os(e,t,o===`water_deep`);break;case`chasm`:e.rect(n,r,i,a).fill(394501),e.rect(n+.04,r+.04,i-.08,a-.08).stroke({width:.08,color:6972248});break;case`rubble_slope`:e.rect(n,r,i,a).fill({color:9078140,alpha:.38});for(let t=0;t<a;t++)for(let a=0;a<i;a++)for(let i=0;i<4;i++){let[o,s]=[n+a+.1+Y(n+a,r+t,10+i)*.8,r+t+.1+Y(n+a,r+t,20+i)*.8];e.circle(o,s,.04+Y(n+a,r+t,30+i)*.05).fill(i%2?6183507:11841445)}break;case`rope_bridge`:{let t=i>=a,[o,s]=t?[i,a]:[a,i],c=(e,i)=>t?[n+e,r+i]:[n+i,r+e],l=(e,t,n,r,i)=>[...c(e+i[0],t),...c(n+i[1],t),...c(n+i[2],r),...c(e+i[3],r)],[u,d]=[.1,s-.1],f=[[9069112,11569754],[8215100,11043418],[9660734,12358242],[8414794,11046250]];for(let t=0;t<Math.round(o*4);t++){let i=t/4+.02,a=(t+1)/4-.02,o=e=>(Y(n*7+t,r*13+t,e)-.5)*.02,c=[o(1),o(2),o(3),o(4)],[u,d]=f[Math.floor(Y(n+t,r-t,5)*f.length)],[p,m]=[.04+o(6),s-.04+o(7)];e.poly(l(i,p,a,m,c)).fill(d),e.poly(l(i+(a-i)*.3,p,a,m,c)).fill(u),e.poly(l(a-(a-i)*.16,p,a,m,c)).fill(6176804),e.poly(l(i,p,a,m,c)).stroke({width:.016,color:L,join:`round`})}let p=[];for(let e of[.08,o-.08])for(let t of[u,d])p.push(c(e,t));for(let[t,n]of p)e.circle(t+.04,n+.05,.11).fill({color:L,alpha:.3});for(let t of[u,d])e.moveTo(...c(.08,t)).lineTo(...c(o-.08,t));e.stroke({width:.06,color:L,cap:`round`});for(let t of[u,d])e.moveTo(...c(.08,t)).lineTo(...c(o-.08,t));e.stroke({width:.03,color:13214826,cap:`round`});for(let t of[u,d])for(let n=.2;n<o-.15;n+=.14)e.moveTo(...c(n-.03,t-.02)).lineTo(...c(n+.03,t+.02));e.stroke({width:.014,color:8018478});for(let[t,n]of p)e.circle(t,n,.1).fill(6965802).stroke({width:.03,color:L}),e.circle(t-.02,n-.02,.06).fill(10122312),e.circle(t-.02,n-.02,.025).fill(6176804);for(let t=1;t<o;t++)e.moveTo(...c(t,.04)).lineTo(...c(t,s-.04));for(let t=1;t<s;t++)e.moveTo(...c(.12,t)).lineTo(...c(o-.12,t));e.stroke({width:.02,color:L,alpha:.3});break}case`stone_bridge`:{let t=i>=a,[o,s]=t?[i,a]:[a,i],c=(e,i)=>t?[n+e,r+i]:[n+i,r+e],l=(e,t,n,r)=>[...c(e,t),...c(n,t),...c(n,r),...c(e,r)],u=Math.min(.34,s*.3);for(let t of[0,1])for(let n=0;n<5;n++){let r=.1+n*.1,[i,a]=t?[s,s+r+.08]:[-r-.08,0];e.poly(l(.06+n*.03,i,o-.06-n*.03,a)).fill({color:0,alpha:.16})}let d=Math.max(1,Math.round((s-2*u)/.5)),f=(s-2*u)/d,p=[9407103,9736068,9012344,9999242];for(let t=0;t<d;t++){let i=t%2?.45:0;for(let a=-i;a<o;a+=.9){let[i,s]=[Math.max(0,a)+.015,Math.min(o,a+.9)-.015];if(s-i<.1)continue;let[c,d]=[u+t*f,u+(t+1)*f];e.poly(l(i,c,s,d)).fill(p[Math.floor(Y(n*5+Math.round(a*4),r*3+t,41)*p.length)]),e.poly(l(i+.03,c+.03,s-.03,c+.09)).fill({color:11578016,alpha:.5}),e.poly(l(i,c,s,d)).stroke({width:.03,color:L,alpha:.85,join:`round`})}}for(let t of[0,1]){let i=t?s-u:0;e.poly(l(0,i,o,i+u)).fill(3091496).stroke({width:.05,color:L,join:`round`});let[a,c]=[i+u*.2,i+u*.8];for(let i=0;i<o;i+=.5){let[s,u]=[i+.025,Math.min(o,i+.5)-.025];e.poly(l(s,a,u,c)).fill(Y(n+Math.round(i*2),r+t,43)<.5?5788491:6446420).stroke({width:.025,color:L,alpha:.9,join:`round`}),e.poly(l(s+.02,a+.02,u-.02,a+.07)).fill({color:9275259,alpha:.6})}}for(let t=1;t<o;t++)e.moveTo(...c(t,u)).lineTo(...c(t,s-u));for(let t=1;t<s;t++)e.moveTo(...c(0,t)).lineTo(...c(o,t));e.stroke({width:.02,color:L,alpha:.25});break}case`stepping_stone`:for(let t=0;t<a;t++)for(let a=0;a<i;a++){let i=(n+a)*31+(r+t)*17,[o,s]=[n+a+.5+(Y(n+a,r+t,5)-.5)*.12,r+t+.5+(Y(n+a,r+t,6)-.5)*.12],c=.3+Y(n+a,r+t,8)*.05;e.poly($o(o+.03,s+.04,c*1.22,i)).fill({color:1319978,alpha:.4}),e.poly($o(o,s,c*1.32,i+1,12)).stroke({width:.018,color:14216424,alpha:.35});let l=$o(o,s,c,i);e.poly(l).fill(6117456).stroke({width:.035,color:L,join:`round`}),e.poly($o(o-.035,s-.04,c*.78,i)).fill(9406846),e.poly($o(o-.075,s-.085,c*.38,i+2,7)).fill({color:12104099,alpha:.9}),e.moveTo(o+c*.15,s-c*.1).lineTo(o+c*.35,s+c*.25).stroke({width:.015,color:4867647,cap:`round`})}for(let t=1;t<i;t++)e.moveTo(n+t,r).lineTo(n+t,r+a);for(let t=1;t<a;t++)e.moveTo(n,r+t).lineTo(n+i,r+t);(i>1||a>1)&&e.stroke({width:.02,color:L,alpha:.3})}if(o.startsWith(`water`)||o===`chasm`){for(let t=1;t<i;t++)e.moveTo(n+t,r).lineTo(n+t,r+a);for(let t=1;t<a;t++)e.moveTo(n,r+t).lineTo(n+i,r+t);e.stroke({width:.02,color:0,alpha:.18})}}ringFit(e){if(this.underground||!se.has(e.kind))return;let t=ko(this.shown,this.level);return t?{c:t.c,r:t.r-Cu/2}:void 0}drawItem(e,t){if(this.drawWay(e,t))return;let{x:n,y:r,w:i,h:a,kind:o}=t;if(qo.has(o)||Jo.has(o))return this.drawTerrain(e,t);if(o===`link`)return this.drawLink(e,t);if(o===`key`)return Qo(e,n+.5,r+.5,Go(this.lookOf(t)));if(o===`ballista`)return ve(e,n+i/2,r+a/2,this.lookOf(t));let s=xs(o),c=.08;if(this.underground&&o===`pillar`)return R().stoneColumn(e,t,this.light,this.columnTones());let l=this.sharedKind(o);if(l){let n={...t,kind:l};if(R().drawFurniture(e,n,this.light,this.lookOf(t),le.has(l)?this.backSide(n):null,this.ringFit(t),this.hallTone(t)))return}let u=this.wallAnchor(t);if((this.underground||!l)&&R().drawUnderProp(e,t,u?.light??this.light,this.lookOf(t),u?[0,-1]:td(t)?this.propWall(t):Po.has(o)?this.backWall(t):Lo.has(o)?this.runDir(t):[0,0],this.railLinks(t),!!u,o===`niche`&&!u?this.rockBehind(t):2,o===`grille`?this.runOf(t):void 0))return;if(o===`sprite`){e.rect(n+.1,r+.1,i-.2,a-.2).fill({color:7888966,alpha:.5}).stroke({width:.05,color:L});return}if(this.drawUnderItem(e,t))return;if(o===`link_down`){e.rect(n+.06,r+.06,.88,.88).fill(1972758).stroke({width:.06,color:L});for(let t=0;t<4;t++)e.rect(n+.1+t*.2,r+.1,.16,.8).fill(7300955-t*789516);e.moveTo(n+.5,r+.25).lineTo(n+.5,r+.75).moveTo(n+.35,r+.6).lineTo(n+.5,r+.75).lineTo(n+.65,r+.6).stroke({width:.08,color:15918792});return}if(o===`table`&&i===1&&a===1){e.circle(n+.5,r+.5,.36).fill(9068600).stroke({width:.06,color:L}),e.circle(n+.5,r+.5,.24).stroke({width:.03,color:L,alpha:.4});return}if(o===`spiral_stair`){let[t,i]=[n+.5,r+.5];e.circle(t,i,.45).fill(8022616).stroke({width:.06,color:L});for(let n=0;n<8;n++){let r=n/8*Math.PI*2;e.moveTo(t,i).lineTo(t+Math.cos(r)*.45,i+Math.sin(r)*.45)}e.stroke({width:.03,color:L,alpha:.7}),e.circle(t,i,.08).fill(L);return}if(o===`bucket`){e.circle(n+.5,r+.5,.18).fill(6179382).stroke({width:.04,color:L});return}if(o===`rack`){e.rect(n+.08,r+.08,i-.16,a-.16).fill(6964264).stroke({width:.06,color:L}),e.moveTo(n+.25,r+a/2).lineTo(n+i-.25,r+a/2).stroke({width:.05,color:4146248});return}if(o===`chair`){e.circle(n+.5,r+.5,.2).fill(7227948).stroke({width:.05,color:L});return}if(o===`booth_seat`){e.roundRect(n+.1,r+.1,.8,.8,.12).fill(8010542).stroke({width:.05,color:L}),e.roundRect(n+.22,r+.22,.56,.56,.08).fill(9390650);return}if(o===`booth_table`){e.rect(n+.08,r+.08,.84,.84).fill(6964264).stroke({width:.06,color:L}),e.rect(n+.16,r+.16,.68,.68).fill(9068600);return}let[d,f,p,m]=[n+c,r+c,n+i-c,r+a-c];if([`barrel`,`statue`,`pillar`,`cauldron`,`anvil`,`vat`].includes(o)){let t=Math.min(i,a)/2-c;e.circle(n+i/2,r+a/2,t).fill(s).stroke({width:.06,color:L}),o===`barrel`&&e.circle(n+i/2,r+a/2,t*.6).stroke({width:.04,color:L,alpha:.6}),o===`vat`&&e.circle(n+i/2,r+a/2,t*.8).fill(10119722).stroke({width:.05,color:L,alpha:.6});return}if(o===`rug`){e.rect(d,f,p-d,m-f).fill({color:s,alpha:.85}).stroke({width:.06,color:14267242}),e.rect(d+.2,f+.2,p-d-.4,m-f-.4).stroke({width:.03,color:14267242,alpha:.8});return}e.rect(d,f,p-d,m-f).fill(s).stroke({width:.06,color:L});let h=i>=a;switch(o){case`bed`:case`cot`:{let[t,n,r,i]=h?[d+.05,f+.05,.35,m-f-.1]:[d+.05,f+.05,p-d-.1,.35];e.rect(t,n,r,i).fill(15261900);let[a,s]=h?[d+.5,f]:[d,f+.5];e.rect(a,s,p-a,m-s).fill(o===`bed`?7045018:9077360);break}case`crate`:e.moveTo(d,f).lineTo(p,m).moveTo(p,f).lineTo(d,m).stroke({width:.05,color:L,alpha:.6});break;case`shelf`:case`bookcase`:{let t=Math.max(i,a)*3;for(let n=1;n<t;n++){let r=n/t;h?e.moveTo(d+r*(p-d),f).lineTo(d+r*(p-d),m):e.moveTo(d,f+r*(m-f)).lineTo(p,f+r*(m-f))}e.stroke({width:.05,color:o===`bookcase`?11553338:9071173});break}case`hearth`:case`forge`:case`oven`:e.rect((d+p)/2-.25,(f+m)/2-.2,.5,.4).fill(14710826);break;case`trapdoor`:e.moveTo(d,(f+m)/2).lineTo(p,(f+m)/2).stroke({width:.05,color:L});break;case`cage`:for(let t=1;t<i*3;t++)e.moveTo(d+t/(i*3)*(p-d),f).lineTo(d+t/(i*3)*(p-d),m);e.stroke({width:.04,color:10131086});break;case`table`:case`long_table`:case`desk`:case`display`:e.rect(d+.1,f+.1,p-d-.2,m-f-.2).fill(9068600);break;case`altar`:e.rect(d+.15,f+.15,p-d-.3,m-f-.3).fill(14208957);break;case`bath`:e.rect(d+.15,f+.15,p-d-.3,m-f-.3).fill(5212840)}}drawUnderItem(e,t){if(!this.underground)return!1;let{x:n,y:r,w:i,h:a,kind:o}=t,[s,c]=[n+i/2,r+a/2],[l,u]=this.light,[d,f]=[-l*.14,-u*.14],p=(e,t)=>{let n=n=>Math.min(255,Math.max(0,Math.round((e>>n&255)*t)));return n(16)<<16|n(8)<<8|n(0)},m=(t,n,r,i=1)=>e.ellipse(t+d*i,n+f*i,r*1.08,r*.96).fill({color:0,alpha:.32}),h=(t,n,r,i,a=1)=>{a>0&&m(t,n,r,a),e.circle(t,n,r).fill(p(i,.72)),e.circle(t+l*r*.16,n+u*r*.16,r*.84).fill(i),e.circle(t+l*r*.4,n+u*r*.4,r*.36).fill({color:p(i,1.35),alpha:.75}),e.circle(t,n,r).stroke({width:.025,color:L})},g=(t,n,r,i,a,o=1)=>{o>0&&e.rect(t+d*o*1.4,n+f*o*1.4,r,i).fill({color:0,alpha:.32}),e.rect(t,n,r,i).fill(a);let s=Math.min(r,i)*.16;e.rect(l<0?t:t+r-s,n,s,i).fill({color:p(a,1.3),alpha:.6}),e.rect(t,u<0?n:n+i-s,r,s).fill({color:p(a,1.3),alpha:.6}),e.rect(l<0?t+r-s:t,n,s,i).fill({color:p(a,.65),alpha:.6}),e.rect(t,u<0?n+i-s:n,r,s).fill({color:p(a,.65),alpha:.6}),e.rect(t,n,r,i).stroke({width:.025,color:L})};switch(o){case`sewage`:case`lava`:return!0;case`trapdoor`:return g(n+.12,r+.12,.76,.76,7227948,0),e.moveTo(n+.12,c).lineTo(n+.88,c).stroke({width:.025,color:L}),e.circle(s,c+.2,.07).stroke({width:.03,color:10265519}),!0;case`winch`:return g(n+.1,r+.2,.8,.6,7227948,1.4),e.ellipse(s,c,.18,.28).fill(4867136).stroke({width:.025,color:L}),!0;case`cot`:{let t=a>=i;return m(s,c,Math.max(i,a)*.32,.6),e.roundRect(n+.15,r+.15,i-.3,a-.3,.15).fill(o===`cot`?8215100:7036229).stroke({width:.025,color:L}),e.roundRect(n+.2,r+.2,t?i-.4:.35,t?.35:a-.4,.1).fill(14208957),!0}case`chest`:return g(n+.16,r+.24,.68,.52,8017200,1),e.rect(n+.16,c-.04,.68,.08).fill(4146248),e.rect(s-.05,c-.06,.1,.12).fill(14267242),!0;case`sarcophagus`:return g(n+.08,r+.08,i-.16,a-.16,12104358,1.4),h(a>i?s:n+.3,a>i?r+.3:c,.11,13617338,0),e.roundRect(a>i?s-.14:n+.45,a>i?r+.45:c-.14,a>i?.28:i-.65,a>i?a-.65:.28,.08).fill({color:13617338,alpha:.85}),!0;case`statue`:return g(n+.1,r+.1,i-.2,a-.2,9078138,1),h(s,c,.24,12104358,2.2),!0;case`pillar`:return h(s,c,Math.min(i,a)*.42,11051670,2.6),!0;case`bookshelf`:{g(n+.1,r+.1,i-.2,a-.2,6176808,2);let t=a>i;for(let o=0;o<6;o++){let s=(o+.5)/6,c=[8330525,1981023,4153130,8017200][o%4];t?e.rect(n+.2,r+.15+s*(a-.4),i-.4,(a-.4)/6-.03).fill(c):e.rect(n+.15+s*(i-.4),r+.2,(i-.4)/6-.03,a-.4).fill(c)}return!0}case`rug`:return e.rect(n+.1,r+.1,i-.2,a-.2).fill({color:7023146,alpha:.75}).stroke({width:.05,color:11569738,alpha:.7}),e.rect(n+.3,r+.3,i-.6,a-.6).stroke({width:.03,color:11569738,alpha:.5}),!0;case`table`:return g(n+.1,r+.1,i-.2,a-.2,8017200,1.2),!0;case`crate`:return g(n+.12,r+.12,.76,.76,10123854,1.2),e.moveTo(n+.14,r+.14).lineTo(n+.86,r+.86).moveTo(n+.86,r+.14).lineTo(n+.14,r+.86).stroke({width:.04,color:6176808,alpha:.7}),!0;case`barrel`:return h(s,c,.36,8017200,1.2),e.circle(s,c,.24).stroke({width:.035,color:4146248,alpha:.8}),!0;case`weapon_rack`:g(n+.15,r+.3,.7,.4,6176808,1.6);for(let t of[.3,.5,.7])e.moveTo(n+t,r+.18).lineTo(n+t,r+.82);return e.stroke({width:.035,color:10265519}),!0;case`cage`:m(s,c,Math.min(i,a)*.45,1.6),e.rect(n+.1,r+.1,i-.2,a-.2).fill({color:1972758,alpha:.35}).stroke({width:.06,color:5591629});for(let t=1;t<i*3;t++)e.moveTo(n+.1+t/(i*3)*(i-.2),r+.1).lineTo(n+.1+t/(i*3)*(i-.2),r+a-.1);return e.stroke({width:.035,color:9078398}),!0;case`rack`:return g(n+.15,r+.1,i-.3,a-.2,7227948,1),e.circle(s,r+.25,.08).circle(s,r+a-.25,.08).fill(4146248),!0;case`altar`:return g(n+.08,r+.12,i-.16,a-.24,12893358,1.6),e.rect(s-.2,c-.08,.4,.16).fill({color:8330525,alpha:.7}),!0;default:return!1}}levelInfo(){return this.shown.levels.map((e,t)=>({name:this.levelName(t),z:e.z,...this.levelWay(e)}))}static siteName(t){return e.names[t]??e.ways[t]}wayItems=null;isWay(e){return this.wayScale(e)>0}wayScale(e){if(!this.wayItems){this.wayItems=new Map;let{nx:e,ny:t}=this.shown,n=this.underground?`b:`:`u:`;for(let r of this.shown.levels)for(let i of r.links??[]){if(!i.to.startsWith(n)||i.far)continue;let a=r.furniture.find(e=>e.x===i.x&&e.y===i.y&&e.w===1&&e.h===1);if(!a)continue;let o=r.cells[a.y*e+a.x],s=!0;for(let n=a.y-1;n<=a.y+1;n++)for(let i=a.x-1;i<=a.x+1;i++)s&&=i>=0&&n>=0&&i<e&&n<t&&r.cells[n*e+i]===o;let c=r.links.some(e=>(e.x!==i.x||e.y!==i.y)&&Math.abs(e.x-i.x)<=1&&Math.abs(e.y-i.y)<=1);this.wayItems.set(a,c?1:s?Gu:Ku)}}return this.wayItems.get(e)??0}linkText(t){let n=t.far,r=t.to===this.shown.id?this.levelName(n.level):e.names[t.to]??n.name;return`${Ru(n.label||n.way)} to ${r}`}linkUp(e){let t=this.shown.levels.findIndex(t=>t.furniture.includes(e)),n=this.shown.levels[t]?.links?.find(t=>t.far&&t.x===e.x&&t.y===e.y);return n?.far?n.to.startsWith(`b:`)||n.to===this.shown.id&&n.far.level>t:!1}drawLink(e,t){let n=We[t.variant??0]??`stairs`,[r,i]=[t.x+.5,t.y+.5],a={...t,w:1,h:1};n===`ladder`?R().drawUnderProp(e,{...a,kind:`ladder`},this.light,0,[0,-1]):n===`passage`?R().drawUnderProp(e,{...a,kind:`tunnel`},this.light,0,[0,-1]):n===`trapdoor`?R().drawFurniture(e,{...a,kind:`trapdoor`},this.light,0):n===`rope`?(e.circle(r,i,.36).fill(1972758).stroke({width:.06,color:L}),e.circle(r+.18,i-.18,.17).fill(11831890).stroke({width:.05,color:L}),e.circle(r+.18,i-.18,.09).stroke({width:.04,color:8018482}),e.moveTo(r+.06,i-.1).quadraticCurveTo(r-.05,i,r-.02,i+.2).stroke({width:.07,color:11831890,cap:`round`})):n===`portal`?(e.circle(r,i,.42).fill({color:7163844,alpha:.3}).stroke({width:.06,color:L}),e.circle(r,i,.31).stroke({width:.08,color:12165887}),e.circle(r,i,.15).fill({color:15656703,alpha:.85})):R().drawUnderProp(e,{...a,kind:this.linkUp(t)?`up`:`down`},this.light,0,[0,-1])}wayLink(e,t){return e.links?.find(e=>e.x===t.x&&e.y===t.y)}wayNear(e,t,n){return e.furniture.find(e=>Math.abs(t-e.x-.5)<this.wayScale(e)/2&&Math.abs(n-e.y-.5)<this.wayScale(e)/2)}drawingWay=!1;drawWay(e,t){if(this.drawingWay||!this.isWay(t))return!1;let[n,r]=[t.x+.5,t.y+.5];this.drawingWay=!0;let[i,a]=[this.wayTurn(),this.wayScale(t)],[o,s]=[[1,0],[0,1],[-1,0],[0,-1]][i],[c,l,u,d]=[a*o,a*s,-a*s,a*o];e.save().setTransform(c,l,u,d,n-(c*n+u*r),r-(l*n+d*r));try{t.kind===`link_down`&&!this.underground?R().drawUnderProp(e,{...t,kind:`down`},this.light,this.lookOf(t),[0,-1]):t.kind===`exit`&&this.underground?R().drawUnderProp(e,{...t,kind:`up`},this.light,this.lookOf(t),[0,-1]):this.drawItem(e,t),this.wayArrow(e,t)}finally{e.restore(),this.drawingWay=!1}return!0}wayArrow(e,t){let n=t.kind===`link_down`||t.kind===`down`;if(!n&&t.kind!==`exit`&&t.kind!==`up`)return;let{x:r,y:i}=t,[a,o,s,c]=n?[.26,.66,.54,.68]:[.72,.3,.42,.28];for(let[t,n]of[[.096,L],[.06,qu]])e.moveTo(r+.5,i+a).lineTo(r+.5,i+o).moveTo(r+.38,i+s).lineTo(r+.5,i+c).lineTo(r+.62,i+s),e.stroke({width:t,color:n,cap:`round`,join:`round`})}waySpots=[];wayMarks=[];wayLabels(t){this.waySpots=[],this.wayMarks=[];let n=new Xt({fontFamily:[`Palatino Linotype`,`Georgia`,`serif`],fontSize:12,fontWeight:`bold`,fill:`#fde68a`,stroke:{color:`#2a1f14`,width:3,join:`round`}}),r=(e,t)=>{let r=new sn({text:e,style:n,anchor:.5,resolution:2});this.labels.addChild(r),this.waySpots.push({text:r,rect:t})};for(let n of t.furniture){if(!this.isWay(n))continue;let i=this.wayLink(t,n),a=i&&e.siteName(i.to),o=this.wayScale(n)/2;r(a?`${this.underground?`Up`:`Down`} to ${a}`:Ru(n.name),[n.x+.5-o,n.y+.5-o,n.x+.5+o,n.y+.5+o])}let i=this.waySpots.length;if(/^u:/.test(this.shown.id)){let n=e.tops[this.shown.id];for(let i of t.furniture)i.kind!==`exit`||t.links?.some(e=>e.x===i.x&&e.y===i.y)||this.style.player&&this.hiddenHazard(i,this.level)||r(`Up to ${n?e.names[n.id]??n.name:`the surface`}`,[i.x,i.y,i.x+i.w,i.y+i.h])}let a=e=>this.style.player&&t.furniture.some(t=>t.x===e.x&&t.y===e.y&&this.hiddenHazard(t,this.level));for(let e of t.links??[])e.far&&!a(e)&&r(this.linkText(e),[e.x,e.y,e.x+1,e.y+1]);for(let e of t.links??[])this.waySpots.some(t=>t.rect[0]<e.x+.5&&e.x+.5<t.rect[2]&&t.rect[1]<e.y+.5&&e.y+.5<t.rect[3])||this.wayMarks.push([e.x,e.y,e.x+1,e.y+1]);let[o,s,c,l]=this.shown.stairs;if(!t.has_stairs||this.underground)return;let u=this.shown.levels[this.level+1];i&&t.z<0&&u?.has_stairs?r(u.z===0?`Up to the ground floor`:`Up to ${this.levelName(this.level+1)}`,[o,s,o+c,s+l]):this.wayMarks.push([o,s,o+c,s+l])}placeWays(e,t){let[n,r]=[Math.cos(e.turn),Math.sin(e.turn)],i=(e,t)=>[e*n-t*r,e*r+t*n],a=(e,t)=>[e*n+t*r,-e*r+t*n],o=(e,t,n,r)=>[e-n,t-r,e+n,t+r],s=(e,t)=>e[0]<t[2]&&t[0]<e[2]&&e[1]<t[3]&&t[1]<e[3],c=(e,t)=>Math.hypot(Math.max(0,t[0]-e[2],e[0]-t[2]),Math.max(0,t[1]-e[3],e[1]-t[3])),l=t=>{let n=[[t[0],t[1]],[t[2],t[1]],[t[0],t[3]],[t[2],t[3]]].map(([t,n])=>i(...e.worldToScreen(...this.toWorld(t,n))));return[Math.min(...n.map(e=>e[0])),Math.min(...n.map(e=>e[1])),Math.max(...n.map(e=>e[0])),Math.max(...n.map(e=>e[1]))]},u=this.waySpots.map(e=>l(e.rect)),d=[...u,...this.wayMarks.map(l)],f=[];this.waySpots.forEach((n,r)=>{let l=n.text;if(l.rotation=-e.turn,l.visible=t>16,!l.visible)return;let p=u[r],m=d.filter((e,t)=>t!==r),[h,g,_]=[l.width/2,l.height/2,3],[v,y]=[(p[0]+p[2])/2,(p[1]+p[3])/2],b=[[v,p[3]+_+g],[v,p[1]-_-g],[p[2]+_+h,y],[p[0]-_-h,y]],x=b.map(([e,t],n)=>{let r=o(e,t,h,g),i=c([e,t,e,t],p),a=Math.min(1/0,...m.map(n=>c([e,t,e,t],n))),s=Math.min(1/0,...[...m,...f].map(e=>c(r,e)));return{x:e,y:t,side:n,lb:r,ok:a>i&&s>0,room:s,lead:a-i}}),S=x.filter(e=>e.ok),C=S.find(e=>e.room>=l.height)??S.sort((e,t)=>t.room-e.room)[0]??x.sort((e,t)=>t.lead-e.lead)[0];for(let e of f)s(C.lb,e)&&(C.y=C.y>=(e[1]+e[3])/2?e[3]+g+1:e[1]-g-1,C.lb=o(C.x,C.y,h,g));l.position.set(...a(C.x,C.y)),f.push(C.lb);let[w,T]=b[C.side^1];for(let e of this.labelSpots){let t=e.text;if(!t.visible)continue;let[n,r]=i(t.x,t.y);if(![p,C.lb].some(e=>s(e,o(n,r,t.width/2+4,t.height/2+2))))continue;let[c,l]=C.side<2?[w,T+(C.side===0?-1:1)*(t.height/2-g)]:[w+(C.side===2?-1:1)*(t.width/2-h),T];t.position.set(...a(c,l))}})}wayTurn(){let e=this.shown;return(Math.round(Math.atan2(-e.axis[1],e.across[1])/(Math.PI/2))%4+4)%4}levelWay(t){let n=this.underground?`b:`:`u:`,r=t.links?.find(t=>t.to.startsWith(n)&&e.siteName(t.to));return r?{way:`${this.underground?`up`:`down`} to ${e.siteName(r.to)}`}:{}}levelName(t){return e.names[`l:${this.shown.id}:${t}`]??this.shown.levels[t].name}roomNameAt(e,t){let n=this.roomAt(e,t);return n?this.roomName(this.level,Number(n.slice(n.lastIndexOf(`:`)+1))):void 0}roomName(t,n){return e.names[`r:${this.shown.id}:${t}:${n}`]??ln(this.shown.levels[t].rooms[n].kind)}};export{ln as $,Pi as A,mi as B,Ho as C,$i as D,Ra as E,Ri as F,hi as G,ai as H,Ai as I,vi as J,gi as K,oi as L,ji as M,Di as N,Ji as O,Mi as P,pn as Q,di as R,Go as S,jo as T,bi as U,fi as V,_i as W,qr as X,li as Y,H as Z,js as _,yc as a,No as b,Qs as c,Js as d,sn as et,zs as f,Ns as g,Vs as h,rl as i,Ei as j,Ti as k,Zs as l,Rs as m,Uu as n,Vt as nt,ec as o,Bs as p,yi as q,Lu as r,it as rt,$s as s,nd as t,Xt as tt,Ys as u,Ms as v,ts as w,Uo as x,Po as y,ni as z};