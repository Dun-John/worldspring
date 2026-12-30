import{B as e,C as t,D as n,J as r,K as i,Q as a,S as o,U as s,V as c,W as l,X as u,Z as d,c as f,ct as p,d as m,f as h,h as g,i as _,it as v,lt as y,n as b,nt as x,ot as S,q as C,r as w,s as T,st as E,t as D,tt as O,w as k,x as A}from"./CanvasPool-BdPaUYtA.js";import{X as j,c as ee,d as M,dt as N,f as P,g as F,l as te,lt as I,m as ne,o as re,q as ie,ut as ae}from"./tables-Bj921Yqp.js";import{t as oe}from"./canvasUtils-DiiLP5gH.js";import{T as se,d as ce,f as le,i as ue,p as de}from"./RenderTargetSystem-vctKAVji.js";import{a as fe,i as pe,n as L,o as me,r as he,s as ge}from"./CanvasRenderer-DjZ80NK1.js";import{t as _e}from"./getPo2TextureFromSource-CwbOPFWE.js";import{d as ve,s as ye,v as be}from"./protocol-Cty3pJwx.js";import{r as xe}from"./assets-CH_gC6Bq.js";import{v as Se}from"./state-CGUkml-1.js";function Ce(e,t,n,r,i,a,o,s){let c=o-n,l=s-r,u=i-n,d=a-r,f=e-n,p=t-r,m=c*c+l*l,h=c*u+l*d,g=c*f+l*p,_=u*u+d*d,v=u*f+d*p,y=1/(m*_-h*h),b=(_*g-h*v)*y,x=(m*v-h*g)*y;return b>=0&&x>=0&&b+x<1}var we=class e extends b{constructor(...t){let n=t[0]??{};n instanceof Float32Array&&(d(a,`use new MeshGeometry({ positions, uvs, indices }) instead`),n={positions:n,uvs:t[1],indices:t[2]}),n={...e.defaultOptions,...n};let r=n.positions||new Float32Array([0,0,1,0,1,1,0,1]),i=n.uvs;i||=n.positions?new Float32Array(r.length):new Float32Array([0,0,1,0,1,1,0,1]);let o=n.indices||new Uint32Array([0,1,2,0,2,3]),s=n.shrinkBuffersToFit,c=new w({data:r,label:`attribute-mesh-positions`,shrinkToFit:s,usage:_.VERTEX|_.COPY_DST}),l=new w({data:i,label:`attribute-mesh-uvs`,shrinkToFit:s,usage:_.VERTEX|_.COPY_DST}),u=new w({data:o,label:`index-mesh-buffer`,shrinkToFit:s,usage:_.INDEX|_.COPY_DST});super({attributes:{aPosition:{buffer:c,format:`float32x2`,stride:8,offset:0},aUV:{buffer:l,format:`float32x2`,stride:8,offset:0}},indexBuffer:u,topology:n.topology}),this.batchMode=`auto`}get positions(){return this.attributes.aPosition.buffer.data}set positions(e){this.attributes.aPosition.buffer.data=e}get uvs(){return this.attributes.aUV.buffer.data}set uvs(e){this.attributes.aUV.buffer.data=e}get indices(){return this.indexBuffer.data}set indices(e){this.indexBuffer.data=e}};we.defaultOptions={topology:`triangle-list`,shrinkBuffersToFit:!1};var Te=we,Ee=class{constructor(){this.batcherName=`default`,this.packAsQuad=!1,this.indexOffset=0,this.attributeOffset=0,this.roundPixels=0,this._batcher=null,this._batch=null,this._textureMatrixUpdateId=-1,this._uvUpdateId=-1}get blendMode(){return this.renderable.groupBlendMode}get topology(){return this._topology||this.geometry.topology}set topology(e){this._topology=e}reset(){this.renderable=null,this.texture=null,this._batcher=null,this._batch=null,this.geometry=null,this._uvUpdateId=-1,this._textureMatrixUpdateId=-1}setTexture(e){this.texture!==e&&(this.texture=e,this._textureMatrixUpdateId=-1)}get uvs(){let e=this.geometry.getBuffer(`aUV`),t=e.data,n=t,r=this.texture.textureMatrix;return r.isSimple||(n=this._transformedUvs,(this._textureMatrixUpdateId!==r._updateID||this._uvUpdateId!==e._updateID)&&((!n||n.length<t.length)&&(n=this._transformedUvs=new Float32Array(t.length)),this._textureMatrixUpdateId=r._updateID,this._uvUpdateId=e._updateID,r.multiplyUvs(t,n))),n}get positions(){return this.geometry.positions}get indices(){return this.geometry.indices}get color(){return this.renderable.groupColorAlpha}get groupTransform(){return this.renderable.groupTransform}get attributeSize(){return this.geometry.positions.length/2}get indexSize(){return this.geometry.indices.length}},De=class{destroy(){}},Oe=class{constructor(e,t){this.localUniforms=new h({uTransformMatrix:{value:new v,type:`mat3x3<f32>`},uColor:{value:new Float32Array([1,1,1,1]),type:`vec4<f32>`},uRound:{value:0,type:`f32`}}),this.localUniformsBindGroup=new m({0:this.localUniforms}),this.renderer=e,this._adaptor=t,this._adaptor.init()}validateRenderable(e){let t=this._getMeshData(e),n=t.batched,r=e.batched;if(t.batched=r,n!==r)return!0;if(r){let n=e._geometry;if(n.indices.length!==t.indexSize||n.positions.length!==t.vertexSize)return t.indexSize=n.indices.length,t.vertexSize=n.positions.length,!0;let r=this._getBatchableMesh(e);return r.texture.uid!==e._texture.uid&&(r._textureMatrixUpdateId=-1),!r._batcher.checkAndUpdateTexture(r,e._texture)}return!1}addRenderable(e,t){let n=this.renderer.renderPipes.batch,r=this._getMeshData(e);if(e.didViewUpdate&&(r.indexSize=e._geometry.indices?.length,r.vertexSize=e._geometry.positions?.length),r.batched){let r=this._getBatchableMesh(e);r.setTexture(e._texture),r.geometry=e._geometry,n.addToBatch(r,t)}else n.break(t),t.add(e)}updateRenderable(e){if(e.batched){let t=this._getBatchableMesh(e);t.setTexture(e._texture),t.geometry=e._geometry,t._batcher.updateElement(t)}}execute(e){if(!e.isRenderable)return;e.state.blend&&(e.state.blendMode=se(e.groupBlendMode,e.texture._source));let t=this.localUniforms;t.uniforms.uTransformMatrix=e.groupTransform,t.uniforms.uRound=this.renderer._roundPixels|e._roundPixels,t.update(),le(e.groupColorAlpha,t.uniforms.uColor,0),this._adaptor.execute(this,e)}_getMeshData(e){var t,n;return(t=e._gpuData)[n=this.renderer.uid]||(t[n]=new De),e._gpuData[this.renderer.uid].meshData||this._initMeshData(e)}_initMeshData(e){return e._gpuData[this.renderer.uid].meshData={batched:e.batched,indexSize:0,vertexSize:0},e._gpuData[this.renderer.uid].meshData}_getBatchableMesh(e){var t,n;return(t=e._gpuData)[n=this.renderer.uid]||(t[n]=new De),e._gpuData[this.renderer.uid].batchableMesh||this._initBatchableMesh(e)}_initBatchableMesh(e){let t=new Ee;return t.renderable=e,t.setTexture(e._texture),t.transform=e.groupTransform,t.roundPixels=this.renderer._roundPixels|e._roundPixels,e._gpuData[this.renderer.uid].batchableMesh=t,t}destroy(){this.localUniforms=null,this.localUniformsBindGroup=null,this._adaptor.destroy(),this._adaptor=null,this.renderer=null}};Oe.extension={type:[p.WebGLPipes,p.WebGPUPipes],name:`mesh`},y.add(Oe);var ke=class extends t{constructor(...e){let t=e[0];t instanceof b&&(d(a,`Mesh: use new Mesh({ geometry, shader }) instead`),t={geometry:t,shader:e[1]},e[3]&&(d(a,`Mesh: drawMode argument has been removed, use geometry.topology instead`),t.geometry.topology=e[3]));let{geometry:n,shader:r,texture:i,roundPixels:o,state:s,...c}=t;super({label:`Mesh`,...c}),this.renderPipeId=`mesh`,this._shader=null,this.allowChildren=!1,this.shader=r??null,this.texture=i??r?.texture??l.WHITE,this.state=s??T.for2d(),this._geometry=n,this._geometry.on(`update`,this.onViewUpdate,this),this.roundPixels=o??!1}get material(){return d(a,`mesh.material property has been removed, use mesh.shader instead`),this._shader}set shader(e){this._shader!==e&&(this._shader=e,this.onViewUpdate())}get shader(){return this._shader}set geometry(e){this._geometry!==e&&(this._geometry?.off(`update`,this.onViewUpdate,this),e.on(`update`,this.onViewUpdate,this),this._geometry=e,this.onViewUpdate())}get geometry(){return this._geometry}set texture(e){e||=l.EMPTY;let t=this._texture;t!==e&&(t&&t.dynamic&&t.off(`update`,this.onViewUpdate,this),e.dynamic&&e.on(`update`,this.onViewUpdate,this),this.shader&&(this.shader.texture=e),this._texture=e,this.onViewUpdate())}get texture(){return this._texture}get batched(){return this._shader||this.state.data&12?!1:this._geometry instanceof Te?this._geometry.batchMode===`auto`?this._geometry.positions.length/2<=100:this._geometry.batchMode===`batch`:!1}get bounds(){return this._geometry.bounds}updateBounds(){this._bounds=this._geometry.bounds}containsPoint(e){let{x:t,y:n}=e;if(!this.bounds.containsPoint(t,n))return!1;let r=this.geometry.getBuffer(`aPosition`).data,i=this.geometry.topology===`triangle-strip`?3:1;if(this.geometry.getIndex()){let e=this.geometry.getIndex().data,a=e.length;for(let o=0;o+2<a;o+=i){let i=e[o]*2,a=e[o+1]*2,s=e[o+2]*2;if(Ce(t,n,r[i],r[i+1],r[a],r[a+1],r[s],r[s+1]))return!0}}else{let e=r.length/2;for(let a=0;a+2<e;a+=i){let e=a*2,i=(a+1)*2,o=(a+2)*2;if(Ce(t,n,r[e],r[e+1],r[i],r[i+1],r[o],r[o+1]))return!0}}return!1}destroy(e){if(super.destroy(e),typeof e==`boolean`?e:e?.texture){let t=typeof e==`boolean`?e:e?.textureSource;this._texture.destroy(t)}this._geometry?.off(`update`,this.onViewUpdate,this),this._texture=null,this._geometry=null,this._shader=null}},Ae=class extends t{constructor(e,t){let{text:n,resolution:r,style:i,anchor:a,width:o,height:s,roundPixels:c,...l}=e;super({...l}),this.batched=!0,this._resolution=null,this._autoResolution=!0,this._didTextUpdate=!0,this._styleClass=t,this.text=n??``,this.style=i,this.resolution=r??null,this.allowChildren=!1,this._anchor=new E({_onUpdate:()=>{this.onViewUpdate()}}),a&&(this.anchor=a),this.roundPixels=c??!1,o!==void 0&&(this.width=o),s!==void 0&&(this.height=s)}get anchor(){return this._anchor}set anchor(e){typeof e==`number`?this._anchor.set(e):this._anchor.copyFrom(e)}set text(e){e=e.toString(),this._text!==e&&(this._text=e,this.onViewUpdate())}get text(){return this._text}set resolution(e){this._autoResolution=e===null,this._resolution=e,this.onViewUpdate()}get resolution(){return this._resolution}get style(){return this._style}set style(e){e||={},this._style?.off(`update`,this.onViewUpdate,this),this._style=e instanceof this._styleClass?e:new this._styleClass(e),this._style.on(`update`,this.onViewUpdate,this),this.onViewUpdate()}get width(){return Math.abs(this.scale.x)*this.bounds.width}set width(e){this._setWidth(e,this.bounds.width)}get height(){return Math.abs(this.scale.y)*this.bounds.height}set height(e){this._setHeight(e,this.bounds.height)}getSize(e){return e||={},e.width=Math.abs(this.scale.x)*this.bounds.width,e.height=Math.abs(this.scale.y)*this.bounds.height,e}setSize(e,t){typeof e==`object`?(t=e.height??e.width,e=e.width):t??=e,e!==void 0&&this._setWidth(e,this.bounds.width),t!==void 0&&this._setHeight(t,this.bounds.height)}containsPoint(e){let t=this.bounds.width,n=this.bounds.height,r=-t*this.anchor.x,i=0;return e.x>=r&&e.x<=r+t&&(i=-n*this.anchor.y,e.y>=i&&e.y<=i+n)}onViewUpdate(){this.didViewUpdate||(this._didTextUpdate=!0),super.onViewUpdate()}destroy(e=!1){this._style?.off(`update`,this.onViewUpdate,this),super.destroy(e),this.owner=null,this._bounds=null,this._anchor=null,(typeof e==`boolean`?e:e?.style)&&this._style.destroy(e),this._style=null,this._text=null}get styleKey(){return`${this._text}:${this._style.styleKey}:${this._resolution}`}};function je(e,t){let n=e[0]??{};return(typeof n==`string`||e[1])&&(d(a,`use new ${t}({ text: "hi!", style }) instead`),n={text:n,style:e[1]}),n}var Me=null,R=null;function Ne(e,t){Me||(Me=A.get().createCanvas(256,128),R=Me.getContext(`2d`,{willReadFrequently:!0}),R.globalCompositeOperation=`copy`,R.globalAlpha=1),(Me.width<e||Me.height<t)&&(Me.width=u(e),Me.height=u(t))}function Pe(e,t,n){for(let r=0,i=4*n*t;r<t;++r,i+=4)if(e[i+3]!==0)return!1;return!0}function Fe(e,t,n,r,i){let a=4*t;for(let t=r,o=r*a+4*n;t<=i;++t,o+=a)if(e[o+3]!==0)return!1;return!0}function Ie(...e){let t=e[0];t.canvas||(t={canvas:e[0],resolution:e[1]});let{canvas:n}=t,r=Math.min(t.resolution??1,1),i=t.width??n.width,a=t.height??n.height,o=t.output;if(Ne(i,a),!R)throw TypeError(`Failed to get canvas 2D context`);R.drawImage(n,0,0,i,a,0,0,i*r,a*r);let s=R.getImageData(0,0,i,a).data,c=0,l=0,u=i-1,d=a-1;for(;l<a&&Pe(s,i,l);)++l;if(l===a)return x.EMPTY;for(;Pe(s,i,d);)--d;for(;Fe(s,i,c,l,d);)++c;for(;Fe(s,i,u,l,d);)--u;return++u,++d,R.globalCompositeOperation=`source-over`,R.strokeRect(c,l,u-c,d-l),R.globalCompositeOperation=`copy`,o??=new x,o.set(c/r,l/r,(u-c)/r,(d-l)/r),o}var Le=class{constructor(e=0,t=0,n=!1){this.first=null,this.items=Object.create(null),this.last=null,this.max=e,this.resetTtl=n,this.size=0,this.ttl=t}clear(){return this.first=null,this.items=Object.create(null),this.last=null,this.size=0,this}delete(e){if(this.has(e)){let t=this.items[e];delete this.items[e],this.size--,t.prev!==null&&(t.prev.next=t.next),t.next!==null&&(t.next.prev=t.prev),this.first===t&&(this.first=t.next),this.last===t&&(this.last=t.prev)}return this}entries(e=this.keys()){let t=Array(e.length);for(let n=0;n<e.length;n++){let r=e[n];t[n]=[r,this.get(r)]}return t}evict(e=!1){if(e||this.size>0){let e=this.first;delete this.items[e.key],--this.size===0?(this.first=null,this.last=null):(this.first=e.next,this.first.prev=null)}return this}expiresAt(e){let t;return this.has(e)&&(t=this.items[e].expiry),t}get(e){let t=this.items[e];if(t!==void 0){if(this.ttl>0&&t.expiry<=Date.now()){this.delete(e);return}return this.moveToEnd(t),t.value}}has(e){return e in this.items}moveToEnd(e){this.last!==e&&(e.prev!==null&&(e.prev.next=e.next),e.next!==null&&(e.next.prev=e.prev),this.first===e&&(this.first=e.next),e.prev=this.last,e.next=null,this.last!==null&&(this.last.next=e),this.last=e,this.first===null&&(this.first=e))}keys(){let e=Array(this.size),t=this.first,n=0;for(;t!==null;)e[n++]=t.key,t=t.next;return e}setWithEvicted(e,t,n=this.resetTtl){let r=null;if(this.has(e))this.set(e,t,!0,n);else{this.max>0&&this.size===this.max&&(r={...this.first},this.evict(!0));let n=this.items[e]={expiry:this.ttl>0?Date.now()+this.ttl:this.ttl,key:e,prev:this.last,next:null,value:t};++this.size===1?this.first=n:this.last.next=n,this.last=n}return r}set(e,t,n=!1,r=this.resetTtl){let i=this.items[e];return n||i!==void 0?(i.value=t,n===!1&&r&&(i.expiry=this.ttl>0?Date.now()+this.ttl:this.ttl),this.moveToEnd(i)):(this.max>0&&this.size===this.max&&this.evict(!0),i=this.items[e]={expiry:this.ttl>0?Date.now()+this.ttl:this.ttl,key:e,prev:this.last,next:null,value:t},++this.size===1?this.first=i:this.last.next=i,this.last=i),this}values(e=this.keys()){let t=Array(e.length);for(let n=0;n<e.length;n++)t[n]=this.get(e[n]);return t}};function Re(e=1e3,t=0,n=!1){if(isNaN(e)||e<0)throw TypeError(`Invalid max value`);if(isNaN(t)||t<0)throw TypeError(`Invalid ttl value`);if(typeof n!=`boolean`)throw TypeError(`Invalid resetTtl value`);return new Le(e,t,n)}function ze(e){return!!e.tagStyles&&Object.keys(e.tagStyles).length>0}function Be(e){return e.includes(`<`)}function Ve(e,t){return e.clone().assign(t)}function He(e,t){let n=[],r=t.tagStyles;if(!ze(t)||!Be(e))return n.push({text:e,style:t}),n;let i=[t],a=[],o=``,s=0;for(;s<e.length;){let t=e[s];if(t===`<`){let c=e.indexOf(`>`,s);if(c===-1){o+=t,s++;continue}let l=e.indexOf(`<`,s+1);if(l!==-1&&l<c){o+=t,s++;continue}let u=e.slice(s+1,c);if(u.startsWith(`/`)){let t=u.slice(1).trim();if(a.length>0&&a[a.length-1]===t){o.length>0&&(n.push({text:o,style:i[i.length-1]}),o=``),i.pop(),a.pop(),s=c+1;continue}o+=e.slice(s,c+1),s=c+1;continue}{let t=u.trim();if(r[t]){o.length>0&&(n.push({text:o,style:i[i.length-1]}),o=``);let e=i[i.length-1],l=Ve(e,r[t]);i.push(l),a.push(t),s=c+1;continue}o+=e.slice(s,c+1),s=c+1;continue}}o+=t,s++}return o.length>0&&n.push({text:o,style:i[i.length-1]}),n}var Ue=new Set([10,13]),We=new Set([9,32,8192,8193,8194,8195,8196,8197,8198,8200,8201,8202,8287,12288]),Ge=new Set([45,8208,8211,8212,173]),Ke=/(\r\n|\r|\n)/,qe=/(?:\r\n|\r|\n)/;function Je(e){return typeof e==`string`&&Ue.has(e.charCodeAt(0))}function z(e,t){return typeof e==`string`&&We.has(e.charCodeAt(0))}function Ye(e){return typeof e==`string`&&Ge.has(e.charCodeAt(0))}function Xe(e){return e===`normal`||e===`pre-line`}function Ze(e){return e===`normal`}function B(e){if(typeof e!=`string`)return``;let t=e.length-1;for(;t>=0&&z(e[t]);)t--;return t<e.length-1?e.slice(0,t+1):e}function Qe(e){let t=[],n=[];if(typeof e!=`string`)return t;for(let r=0;r<e.length;r++){let i=e[r],a=e[r+1];if(z(i,a)||Je(i)){n.length>0&&(t.push(n.join(``)),n.length=0),i===`\r`&&a===`
`?(t.push(`\r
`),r++):t.push(i);continue}n.push(i),Ye(i)&&a&&!z(a)&&!Je(a)&&(t.push(n.join(``)),n.length=0)}return n.length>0&&t.push(n.join(``)),t}function $e(e,t,n,r){let i=n(e),a=[];for(let n=0;n<i.length;n++){let o=i[n],s=o,c=1;for(;i[n+c];){let a=i[n+c];if(!r(s,a,e,n,t))o+=a,s=a,c++;else break}n+=c-1,a.push(o)}return a}var et=/\r\n|\r|\n/g;function tt(e,t,n,r,i,a,o,s,c){let l=He(e,t);if(Ze(t.whiteSpace))for(let e=0;e<l.length;e++){let t=l[e];l[e]={text:t.text.replace(et,` `),style:t.style}}let u=[],d=[];for(let e of l){let t=e.text.split(Ke);for(let n=0;n<t.length;n++){let r=t[n];r===`\r
`||r===`\r`||r===`
`?(u.push(d),d=[]):r.length>0&&d.push({text:r,style:e.style})}}(d.length>0||u.length===0)&&u.push(d);let f=n?nt(u,t,r,a,s,c):u,p=[],m=[],h=[],g=[],_=[],v=0,y=t._fontString,b=o(y);b.fontSize===0&&(b.fontSize=t.fontSize,b.ascent=t.fontSize);let x=``,S=!!t.dropShadow,C=t._stroke?.width||0;for(let e of f){let n=0,a=b.ascent,s=b.descent,c=``;for(let t of e){let e=t.style._fontString,l=o(e);e!==x&&(r.font=e,x=e);let u=i(t.text,t.style.letterSpacing,r);n+=u,a=Math.max(a,l.ascent),s=Math.max(s,l.descent),c+=t.text;let d=t.style._stroke?.width||0;d>C&&(C=d),!S&&t.style.dropShadow&&(S=!0)}e.length===0&&(a=b.ascent,s=b.descent),p.push(n),m.push(a),h.push(s),_.push(c);let l=t.lineHeight||a+s;g.push(l+t.leading),v=Math.max(v,n)}let w=C,T=v+w+(t.dropShadow?t.dropShadow.distance:0),E=0;for(let e=0;e<g.length;e++)E+=g[e];return E=Math.max(E,g[0]+w),{width:T,height:E+(t.dropShadow?t.dropShadow.distance:0),lines:_,lineWidths:p,lineHeight:(t.lineHeight||b.fontSize)+t.leading,maxLineWidth:v,fontProperties:b,runsByLine:f,lineAscents:m,lineDescents:h,lineHeights:g,hasDropShadow:S}}function nt(e,t,n,r,i,a){let{letterSpacing:o,whiteSpace:s,wordWrapWidth:c,breakWords:l}=t,u=Xe(s),d=c+o,f={},p=``,m=(e,t)=>{let i=`${e}|${t.styleKey}`,a=f[i];if(a===void 0){let o=t._fontString;o!==p&&(n.font=o,p=o),a=r(e,t.letterSpacing,n)+t.letterSpacing,f[i]=a}return a},h=[];for(let t of e){let e=rt(t),n=h.length,r=t=>{let n=0,r=t;do{let{token:t,style:i}=e[r];n+=m(t,i),r++}while(r<e.length&&e[r].continuesFromPrevious);return n},o=t=>{let n=[],r=t;do n.push({token:e[r].token,style:e[r].style}),r++;while(r<e.length&&e[r].continuesFromPrevious);return n},s=[],c=0,f=!u,p=null,g=()=>{p&&p.text.length>0&&s.push(p),p=null},_=()=>{if(g(),s.length>0){let e=s[s.length-1];e.text=B(e.text),e.text.length===0&&s.pop()}h.push(s),s=[],c=0,f=!1};for(let t=0;t<e.length;t++){let{token:n,style:v,continuesFromPrevious:y}=e[t],b=m(n,v);if(u){let e=z(n),t=p?.text[p.text.length-1]??s[s.length-1]?.text.slice(-1)??``,r=t?z(t):!1;if(e&&r)continue}let x=!y,S=x?r(t):b;if(S>d&&x){if(c>0&&_(),l){let e=o(t);for(let t=0;t<e.length;t++){let n=e[t].token,r=e[t].style,o=$e(n,l,a,i);for(let e of o){let t=m(e,r);t+c>d&&_(),!p||p.style!==r?(g(),p={text:e,style:r}):p.text+=e,c+=t}}t+=e.length-1}else{let e=o(t);g(),h.push(e.map(e=>({text:e.token,style:e.style}))),f=!1,t+=e.length-1}}else if(S+c>d&&x){if(z(n)){f=!1;continue}_(),p={text:n,style:v},c=b}else if(y&&!l)!p||p.style!==v?(g(),p={text:n,style:v}):p.text+=n,c+=b;else{let e=z(n);if(c===0&&e&&!f)continue;!p||p.style!==v?(g(),p={text:n,style:v}):p.text+=n,c+=b}}if(g(),s.length>0){let e=s[s.length-1];e.text=B(e.text),e.text.length===0&&s.pop()}(s.length>0||h.length===n)&&h.push(s)}return h}function rt(e){let t=[],n=!1;for(let r of e){let e=Qe(r.text),i=!0;for(let a of e){let e=z(a)||Je(a),o=i&&n&&!e;t.push({token:a,style:r.style,continuesFromPrevious:o}),n=!e,i=!1}}return t}var it={willReadFrequently:!0};function at(e,t,n,r,i){let a=n[e];return typeof a!=`number`&&(a=i(e,t,r)+t,n[e]=a),a}function ot(e,t,n,r,i,a,o){let s=n.getContext(`2d`,it);s.font=t._fontString;let c=0,l=``,u=[],d=Object.create(null),{letterSpacing:f,whiteSpace:p}=t,m=Xe(p),h=Ze(p),g=!m,_=t.wordWrapWidth+f,v=Qe(e);for(let e=0;e<v.length;e++){let n=v[e];if(Je(n)){if(!h){u.push(B(l)),g=!m,l=``,c=0;continue}n=` `}if(m){let e=z(n),t=z(l[l.length-1]);if(e&&t)continue}let p=at(n,f,d,s,r);if(p>_){if(l!==``&&(u.push(B(l)),l=``,c=0),i(n,t.breakWords)){let e=$e(n,t.breakWords,o,a);for(let t of e){let e=at(t,f,d,s,r);e+c>_&&(u.push(B(l)),g=!1,l=``,c=0),l+=t,c+=e}}else l.length>0&&(u.push(B(l)),l=``,c=0),u.push(B(n)),g=!1,l=``,c=0}else p+c>_&&(g=!1,u.push(B(l)),l=``,c=0),(l.length>0||!z(n)||g)&&(l+=n,c+=p)}let y=B(l);return y.length>0&&u.push(y),u.join(`
`)}var st={willReadFrequently:!0},V=class e{static get experimentalLetterSpacingSupported(){let t=e._experimentalLetterSpacingSupported;if(t===void 0){let n=A.get().getCanvasRenderingContext2D().prototype;t=e._experimentalLetterSpacingSupported=`letterSpacing`in n||`textLetterSpacing`in n}return t}constructor(e,t,n,r,i,a,o,s,c,l){this.text=e,this.style=t,this.width=n,this.height=r,this.lines=i,this.lineWidths=a,this.lineHeight=o,this.maxLineWidth=s,this.fontProperties=c,l&&(this.runsByLine=l.runsByLine,this.lineAscents=l.lineAscents,this.lineDescents=l.lineDescents,this.lineHeights=l.lineHeights,this.hasDropShadow=l.hasDropShadow)}static measureText(t=` `,n,r=e._canvas,i=n.wordWrap){let a=`${t}-${n.styleKey}-wordWrap-${i}`;if(e._measurementCache.has(a))return e._measurementCache.get(a);if(ze(n)&&Be(t)){let r=tt(t,n,i,e._context,e._measureText,e._measureTextAdvance,e.measureFont,e.canBreakChars,e.wordWrapSplit),o=new e(t,n,r.width,r.height,r.lines,r.lineWidths,r.lineHeight,r.maxLineWidth,r.fontProperties,{runsByLine:r.runsByLine,lineAscents:r.lineAscents,lineDescents:r.lineDescents,lineHeights:r.lineHeights,hasDropShadow:r.hasDropShadow});return e._measurementCache.set(a,o),o}let o=n._fontString,s=e.measureFont(o);s.fontSize===0&&(s.fontSize=n.fontSize,s.ascent=n.fontSize,s.descent=0);let c=e._context;c.font=o;let l=(i?e._wordWrap(t,n,r):t).split(qe),u=Array(l.length),d=0;for(let t=0;t<l.length;t++){let r=e._measureText(l[t],n.letterSpacing,c);u[t]=r,d=Math.max(d,r)}let f=n._stroke?.width??0,p=n.lineHeight||s.fontSize,m=e._adjustWidthForStyle(d,n),h=Math.max(p,s.fontSize+f)+(l.length-1)*(p+n.leading),g=e._adjustHeightForStyle(h,n),_=new e(t,n,m,g,l,u,p+n.leading,d,s);return e._measurementCache.set(a,_),_}static _adjustWidthForStyle(e,t){let n=e+(t._stroke?.width||0);return t.dropShadow&&(n+=t.dropShadow.distance),n}static _adjustHeightForStyle(e,t){let n=e;return t.dropShadow&&(n+=t.dropShadow.distance),n}static _measureText(t,n,r){let{metricWidth:i,metrics:a,letterSpacingVal:o}=e._measureTextCore(t,n,r),s=-(a.actualBoundingBoxLeft??0),c=(a.actualBoundingBoxRight??0)-s;return a.width>0&&(c+=o),Math.max(i,c)}static _measureTextAdvance(t,n,r){return e._measureTextCore(t,n,r).metricWidth}static _measureTextCore(t,n,r){let i=!1;e.experimentalLetterSpacingSupported&&(e.experimentalLetterSpacing?(r.letterSpacing=`${n}px`,r.textLetterSpacing=`${n}px`,i=!0):(r.letterSpacing=`0px`,r.textLetterSpacing=`0px`));let a=r.measureText(t),o=a.width,s=0;return o>0&&(s=i?-n:(e.graphemeSegmenter(t).length-1)*n,o+=s),{metricWidth:o,metrics:a,letterSpacingVal:s}}static _wordWrap(t,n,r=e._canvas){return ot(t,n,r,e._measureTextAdvance,e.canBreakWords,e.canBreakChars,e.wordWrapSplit)}static isBreakingSpace(e,t){return z(e,t)}static canBreakWords(e,t){return t}static canBreakChars(e,t,n,r,i){return!0}static wordWrapSplit(t){return e.graphemeSegmenter(t)}static measureFont(t){if(e._fonts[t])return e._fonts[t];let n=e._context;n.font=t;let r=n.measureText(e.METRICS_STRING+e.BASELINE_SYMBOL),i=r.actualBoundingBoxAscent??0,a=r.actualBoundingBoxDescent??0,o={ascent:i,descent:a,fontSize:i+a};return e._fonts[t]=o,o}static clearMetrics(t=``){t?delete e._fonts[t]:e._fonts={}}static get _canvas(){if(!e.__canvas){let t;try{let n=new OffscreenCanvas(0,0);if(n.getContext(`2d`,st)?.measureText)return e.__canvas=n,n;t=A.get().createCanvas()}catch{t=A.get().createCanvas()}t.width=t.height=10,e.__canvas=t}return e.__canvas}static get _context(){return e.__context||=e._canvas.getContext(`2d`,st),e.__context}};V.METRICS_STRING=`|ÉqÅ`,V.BASELINE_SYMBOL=`M`,V.BASELINE_MULTIPLIER=1.4,V.HEIGHT_MULTIPLIER=2,V.graphemeSegmenter=(()=>{if(typeof Intl?.Segmenter==`function`){let e=new Intl.Segmenter;return t=>{let n=e.segment(t),r=[],i=0;for(let e of n)r[i++]=e.segment;return r}}return e=>[...e]})(),V.experimentalLetterSpacing=!1,V._fonts={},V._measurementCache=Re(1e3);var H=V,ct=[`serif`,`sans-serif`,`monospace`,`cursive`,`fantasy`,`system-ui`];function lt(e){let t=typeof e.fontSize==`number`?`${e.fontSize}px`:e.fontSize,n=e.fontFamily;Array.isArray(e.fontFamily)||(n=e.fontFamily.split(`,`));for(let e=n.length-1;e>=0;e--){let t=n[e].trim();!/([\"\'])[^\'\"]+\1/.test(t)&&!ct.includes(t)&&(t=`"${t}"`),n[e]=t}return`${e.fontStyle} ${e.fontVariant} ${e.fontWeight} ${t} ${n.join(`,`)}`}var ut=1e5;function dt(t,n,r,i=0,a=0,o=0){if(t.texture===l.WHITE&&!t.fill)return c.shared.setValue(t.color).setAlpha(t.alpha??1).toHexa();if(!t.fill){let e=n.createPattern(t.texture.source.resource,`repeat`),r=t.matrix.copyTo(v.shared);return r.scale(t.texture.source.pixelWidth,t.texture.source.pixelHeight),e.setTransform(r),e}if(t.fill instanceof me){let e=t.fill,r=n.createPattern(e.texture.source.resource,`repeat`);return oe.applyPatternTransform(r,e.transform,!1),r}if(t.fill instanceof ge){let e=t.fill,s=e.type===`linear`,l=e.textureSpace===`local`,u=1,d=1;l&&r&&(u=r.width+i,d=r.height+i);let f,p=!1;if(s){let{start:t,end:r}=e;f=n.createLinearGradient(t.x*u+a,t.y*d+o,r.x*u+a,r.y*d+o),p=Math.abs(r.x-t.x)<Math.abs((r.y-t.y)*.1)}else{let{center:t,innerRadius:r,outerCenter:i,outerRadius:s}=e;f=n.createRadialGradient(t.x*u+a,t.y*d+o,r*u,i.x*u+a,i.y*d+o,s*u)}if(p&&l&&r){let t=r.lineHeight/d;for(let n=0;n<r.lines.length;n++){let a=(n*r.lineHeight+i/2)/d;e.colorStops.forEach(e=>{let n=a+e.offset*t;n=Math.max(0,Math.min(1,n)),f.addColorStop(Math.floor(n*ut)/ut,c.shared.setValue(e.color).toHex())})}}else e.colorStops.forEach(e=>{f.addColorStop(e.offset,c.shared.setValue(e.color).toHex())});return f}return e(`FillStyle not recognised`,t),`red`}var ft=new x;function pt(e){let t=0;for(let n=0;n<e.length;n++)e.charCodeAt(n)===32&&t++;return t}var mt=new class{getCanvasAndContext(e){let{text:t,style:n,resolution:r=1}=e,i=n._getFinalPadding(),a=H.measureText(t||` `,n),o=Math.ceil(Math.ceil(Math.max(1,a.width)+i*2)*r),s=Math.ceil(Math.ceil(Math.max(1,a.height)+i*2)*r),c=D.getOptimalCanvasAndContext(o,s);return this._renderTextToCanvas(n,i,r,c,a),{canvasAndContext:c,frame:n.trim?Ie({canvas:c.canvas,width:o,height:s,resolution:1,output:ft}):ft.set(0,0,o,s)}}returnCanvasAndContext(e){D.returnCanvasAndContext(e)}_renderTextToCanvas(e,t,n,r,i){if(i.runsByLine&&i.runsByLine.length>0){this._renderTaggedTextToCanvas(i,e,t,n,r);return}let{canvas:a,context:o}=r,s=lt(e),c=i.lines,l=i.lineHeight,u=i.lineWidths,d=i.maxLineWidth,f=i.fontProperties,p=a.height;if(o.resetTransform(),o.scale(n,n),o.textBaseline=e.textBaseline,e._stroke?.width){let t=e._stroke;o.lineWidth=t.width,o.miterLimit=t.miterLimit,o.lineJoin=t.join,o.lineCap=t.cap}o.font=s;let m,h,g=e.dropShadow?2:1,_=(e._stroke?.width??0)/2,v=(l-f.fontSize)/2;l-f.fontSize<0&&(v=0);for(let a=0;a<g;++a){let s=e.dropShadow&&a===0,g=s?Math.ceil(Math.max(1,p)+t*2):0,y=g*n;if(s)this._setupDropShadow(o,e,n,y);else{let n=e._gradientBounds,r=e._gradientOffset;if(n){let a={width:n.width,height:n.height,lineHeight:n.height,lines:i.lines};this._setFillAndStrokeStyles(o,e,a,t,_,r?.x??0,r?.y??0)}else r?this._setFillAndStrokeStyles(o,e,i,t,_,r.x,r.y):this._setFillAndStrokeStyles(o,e,i,t,_);o.shadowColor=`rgba(0,0,0,0)`}for(let n=0;n<c.length;n++){m=_,h=_+n*l+f.ascent+v,m+=this._getAlignmentOffset(u[n],d,e.align);let i=0;if(e.align===`justify`&&e.wordWrap&&n<c.length-1){let e=pt(c[n]);e>0&&(i=(d-u[n])/e)}e._stroke?.width&&this._drawLetterSpacing(c[n],e,r,m+t,h+t-g,!0,i),e._fill!==void 0&&this._drawLetterSpacing(c[n],e,r,m+t,h+t-g,!1,i)}}}_renderTaggedTextToCanvas(e,t,n,r,i){let{canvas:a,context:o}=i,{runsByLine:s,lineWidths:c,maxLineWidth:l,lineAscents:u,lineHeights:d,hasDropShadow:f}=e,p=a.height;o.resetTransform(),o.scale(r,r),o.textBaseline=t.textBaseline;let m=f?2:1,h=t._stroke?.width??0;for(let e of s)for(let t of e){let e=t.style._stroke?.width??0;e>h&&(h=e)}let g=h/2,_=[];for(let e=0;e<s.length;e++){let t=s[e],n=[];for(let e of t){let t=lt(e.style);o.font=t,n.push({width:H._measureText(e.text,e.style.letterSpacing,o),font:t})}_.push(n)}for(let e=0;e<m;++e){let a=f&&e===0,m=a?Math.ceil(Math.max(1,p)+n*2):0,h=m*r;a||(o.shadowColor=`rgba(0,0,0,0)`);let v=g;for(let e=0;e<s.length;e++){let f=s[e],p=c[e],y=u[e],b=d[e],x=_[e],S=g;S+=this._getAlignmentOffset(p,l,t.align);let C=0;if(t.align===`justify`&&t.wordWrap&&e<s.length-1){let e=0;for(let t of f)e+=pt(t.text);e>0&&(C=(l-p)/e)}let w=v+y,T=S+n;for(let e=0;e<f.length;e++){let t=f[e],{width:s,font:c}=x[e];if(o.font=c,o.textBaseline=t.style.textBaseline,t.style._stroke?.width){let e=t.style._stroke;if(o.lineWidth=e.width,o.miterLimit=e.miterLimit,o.lineJoin=e.join,o.lineCap=e.cap,a){if(t.style.dropShadow)this._setupDropShadow(o,t.style,r,h);else{let e=pt(t.text);T+=s+e*C;continue}}else{let r=H.measureFont(c),i=t.style.lineHeight||r.fontSize;o.strokeStyle=dt(e,o,{width:s,height:i,lineHeight:i,lines:[t.text]},n*2,T-n,v)}this._drawLetterSpacing(t.text,t.style,i,T,w+n-m,!0,C)}let l=pt(t.text);T+=s+l*C}T=S+n;for(let e=0;e<f.length;e++){let t=f[e],{width:s,font:c}=x[e];if(o.font=c,o.textBaseline=t.style.textBaseline,t.style._fill!==void 0){if(a){if(t.style.dropShadow)this._setupDropShadow(o,t.style,r,h);else{let e=pt(t.text);T+=s+e*C;continue}}else{let e=H.measureFont(c),r=t.style.lineHeight||e.fontSize,i={width:s,height:r,lineHeight:r,lines:[t.text]};o.fillStyle=dt(t.style._fill,o,i,n*2,T-n,v)}this._drawLetterSpacing(t.text,t.style,i,T,w+n-m,!1,C)}let l=pt(t.text);T+=s+l*C}v+=b}}}_setFillAndStrokeStyles(e,t,n,r,i,a=0,o=0){if(e.fillStyle=t._fill?dt(t._fill,e,n,r*2,a,o):null,t._stroke?.width){let s=i+r*2;e.strokeStyle=dt(t._stroke,e,n,s,a,o)}}_setupDropShadow(e,t,n,r){e.fillStyle=`black`,e.strokeStyle=`black`;let i=t.dropShadow,a=i.color,o=i.alpha;e.shadowColor=c.shared.setValue(a).setAlpha(o).toRgbaString();let s=i.blur*n,l=i.distance*n;e.shadowBlur=s,e.shadowOffsetX=Math.cos(i.angle)*l,e.shadowOffsetY=Math.sin(i.angle)*l+r}_getAlignmentOffset(e,t,n){return n===`right`?t-e:n===`center`?(t-e)/2:0}_drawLetterSpacing(e,t,n,r,i,a=!1,o=0){let{context:s}=n,c=t.letterSpacing,l=!1;if(H.experimentalLetterSpacingSupported&&(H.experimentalLetterSpacing?(s.letterSpacing=`${c}px`,s.textLetterSpacing=`${c}px`,l=!0):(s.letterSpacing=`0px`,s.textLetterSpacing=`0px`)),(c===0||l)&&o===0){a?s.strokeText(e,r,i):s.fillText(e,r,i);return}if(o!==0&&(c===0||l)){let t=e.split(` `),n=r,c=s.measureText(` `).width;for(let e=0;e<t.length;e++)a?s.strokeText(t[e],n,i):s.fillText(t[e],n,i),n+=s.measureText(t[e]).width+c+o;return}let u=r,d=H.graphemeSegmenter(e),f=s.measureText(e).width,p=0;for(let e=0;e<d.length;++e){let t=d[e];a?s.strokeText(t,u,i):s.fillText(t,u,i);let n=``;for(let t=e+1;t<d.length;++t)n+=d[t];p=s.measureText(n).width,u+=f-p+c,t===` `&&(u+=o),f=p}}},ht=class e extends S{constructor(t={}){super(),this.uid=O(`textStyle`),this._tick=0,this._cachedFontString=null,gt(t),t instanceof e&&(t=t._toObject());let n={...e.defaultTextStyle,...t};for(let e in n){let t=e;this[t]=n[e]}this._tagStyles=t.tagStyles??void 0,this.update(),this._tick=0}get align(){return this._align}set align(e){this._align!==e&&(this._align=e,this.update())}get breakWords(){return this._breakWords}set breakWords(e){this._breakWords!==e&&(this._breakWords=e,this.update())}get dropShadow(){return this._dropShadow}set dropShadow(t){this._dropShadow!==t&&(this._dropShadow=typeof t==`object`&&t?this._createProxy({...e.defaultDropShadow,...t}):t?this._createProxy({...e.defaultDropShadow}):null,this.update())}get fontFamily(){return this._fontFamily}set fontFamily(e){this._fontFamily!==e&&(this._fontFamily=e,this.update())}get fontSize(){return this._fontSize}set fontSize(e){this._fontSize!==e&&(this._fontSize=typeof e==`string`?parseInt(e,10):e,this.update())}get fontStyle(){return this._fontStyle}set fontStyle(e){this._fontStyle!==e&&(this._fontStyle=e.toLowerCase(),this.update())}get fontVariant(){return this._fontVariant}set fontVariant(e){this._fontVariant!==e&&(this._fontVariant=e,this.update())}get fontWeight(){return this._fontWeight}set fontWeight(e){this._fontWeight!==e&&(this._fontWeight=e,this.update())}get leading(){return this._leading}set leading(e){this._leading!==e&&(this._leading=e,this.update())}get letterSpacing(){return this._letterSpacing}set letterSpacing(e){this._letterSpacing!==e&&(this._letterSpacing=e,this.update())}get lineHeight(){return this._lineHeight}set lineHeight(e){this._lineHeight!==e&&(this._lineHeight=e,this.update())}get padding(){return this._padding}set padding(e){this._padding!==e&&(this._padding=e,this.update())}get filters(){return this._filters}set filters(e){this._filters!==e&&(this._filters=Object.freeze(e),this.update())}get trim(){return this._trim}set trim(e){this._trim!==e&&(this._trim=e,this.update())}get textBaseline(){return this._textBaseline}set textBaseline(e){this._textBaseline!==e&&(this._textBaseline=e,this.update())}get whiteSpace(){return this._whiteSpace}set whiteSpace(e){this._whiteSpace!==e&&(this._whiteSpace=e,this.update())}get wordWrap(){return this._wordWrap}set wordWrap(e){this._wordWrap!==e&&(this._wordWrap=e,this.update())}get wordWrapWidth(){return this._wordWrapWidth}set wordWrapWidth(e){this._wordWrapWidth!==e&&(this._wordWrapWidth=e,this.update())}get fill(){return this._originalFill}set fill(e){e!==this._originalFill&&(this._originalFill=e,this._isFillStyle(e)&&(this._originalFill=this._createProxy({...he.defaultFillStyle,...e},()=>{this._fill=pe({...this._originalFill},he.defaultFillStyle)})),this._fill=pe(e===0?`black`:e,he.defaultFillStyle),this.update())}get stroke(){return this._originalStroke}set stroke(e){e!==this._originalStroke&&(this._originalStroke=e,this._isFillStyle(e)&&(this._originalStroke=this._createProxy({...he.defaultStrokeStyle,...e},()=>{this._stroke=fe({...this._originalStroke},he.defaultStrokeStyle)})),this._stroke=fe(e,he.defaultStrokeStyle),this.update())}get tagStyles(){return this._tagStyles}set tagStyles(e){this._tagStyles!==e&&(this._tagStyles=e??void 0,this.update())}update(){this._tick++,this._cachedFontString=null,this.emit(`update`,this)}reset(){let t=e.defaultTextStyle;for(let e in t)this[e]=t[e]}assign(e){for(let t in e){let n=t;this[n]=e[t]}return this}get styleKey(){return`${this.uid}-${this._tick}`}get _fontString(){return this._cachedFontString===null&&(this._cachedFontString=lt(this)),this._cachedFontString}_toObject(){return{align:this.align,breakWords:this.breakWords,dropShadow:this._dropShadow?{...this._dropShadow}:null,fill:this._fill?{...this._fill}:void 0,fontFamily:this.fontFamily,fontSize:this.fontSize,fontStyle:this.fontStyle,fontVariant:this.fontVariant,fontWeight:this.fontWeight,leading:this.leading,letterSpacing:this.letterSpacing,lineHeight:this.lineHeight,padding:this.padding,stroke:this._stroke?{...this._stroke}:void 0,textBaseline:this.textBaseline,trim:this.trim,whiteSpace:this.whiteSpace,wordWrap:this.wordWrap,wordWrapWidth:this.wordWrapWidth,filters:this._filters?[...this._filters]:void 0,tagStyles:this._tagStyles?{...this._tagStyles}:void 0}}clone(){return new e(this._toObject())}_getFinalPadding(){let e=0;if(this._filters)for(let t=0;t<this._filters.length;t++)e+=this._filters[t].padding;return Math.max(this._padding,e)}destroy(e=!1){if(this.removeAllListeners(),typeof e==`boolean`?e:e?.texture){let t=typeof e==`boolean`?e:e?.textureSource;this._fill?.texture&&this._fill.texture.destroy(t),this._originalFill?.texture&&this._originalFill.texture.destroy(t),this._stroke?.texture&&this._stroke.texture.destroy(t),this._originalStroke?.texture&&this._originalStroke.texture.destroy(t)}this._fill=null,this._stroke=null,this.dropShadow=null,this._originalStroke=null,this._originalFill=null}_createProxy(e,t){return new Proxy(e,{set:(e,n,r)=>e[n]===r||(e[n]=r,t?.(n,r),this.update(),!0)})}_isFillStyle(e){return(e??null)!==null&&!(c.isColorLike(e)||e instanceof ge||e instanceof me)}};ht.defaultDropShadow={alpha:1,angle:Math.PI/6,blur:0,color:`black`,distance:5},ht.defaultTextStyle={align:`left`,breakWords:!1,dropShadow:null,fill:`black`,fontFamily:`Arial`,fontSize:26,fontStyle:`normal`,fontVariant:`normal`,fontWeight:`normal`,leading:0,letterSpacing:0,lineHeight:0,padding:0,stroke:null,textBaseline:`alphabetic`,trim:!1,whiteSpace:`pre`,wordWrap:!1,wordWrapWidth:100};var U=ht;function gt(t){let n=t;if(typeof n.dropShadow==`boolean`&&n.dropShadow){let e=U.defaultDropShadow;t.dropShadow={alpha:n.dropShadowAlpha??e.alpha,angle:n.dropShadowAngle??e.angle,blur:n.dropShadowBlur??e.blur,color:n.dropShadowColor??e.color,distance:n.dropShadowDistance??e.distance}}if(n.strokeThickness!==void 0){d(a,`strokeThickness is now a part of stroke`);let e=n.stroke,r={};if(c.isColorLike(e))r.color=e;else if(e instanceof ge||e instanceof me)r.fill=e;else if(Object.hasOwnProperty.call(e,`color`)||Object.hasOwnProperty.call(e,`fill`))r=e;else throw Error(`Invalid stroke value.`);t.stroke={...r,width:n.strokeThickness}}if(Array.isArray(n.fillGradientStops)){if(d(a,"gradient fill is now a fill pattern: `new FillGradient(...)`"),!Array.isArray(n.fill)||n.fill.length===0)throw Error(`Invalid fill value. Expected an array of colors for gradient fill.`);n.fill.length!==n.fillGradientStops.length&&e(`The number of fill colors must match the number of fill gradient stops.`);let r=new ge({start:{x:0,y:0},end:{x:0,y:1},textureSpace:`local`}),i=n.fillGradientStops.slice(),o=n.fill.map(e=>c.shared.setValue(e).toNumber());i.forEach((e,t)=>{r.addColorStop(e,o[t])}),t.fill={fill:r}}}var _t=!1;function vt(t){if(_t)return;let n=new r({scaleMode:t.scaleMode});t._resourceId!==n._resourceId&&(_t=!0,e(`Text textureStyle: only scaleMode is applied to a text texture, the other fields are ignored`))}function yt(e,t){let{texture:n,bounds:r}=e,i=t._style._getFinalPadding();s(r,t._anchor,n);let a=t._anchor._x*i*2,o=t._anchor._y*i*2;r.minX-=i-a,r.minY-=i-o,r.maxX-=i-a,r.maxY-=i-o}var bt=class extends ce{},xt=class{constructor(e){this._renderer=e,e.runners.resolutionChange.add(this),e.runners.contextChange.add(this),this._managedTexts=new de({renderer:e,type:`renderable`,onUnload:this.onTextUnload.bind(this),name:`canvasText`})}resolutionChange(){for(let e in this._managedTexts.items){let t=this._managedTexts.items[e];t?._autoResolution&&t.onViewUpdate()}}contextChange(){for(let e in this._managedTexts.items)this._managedTexts.items[e]?.unload()}validateRenderable(e){let t=this._getGpuText(e),n=e.styleKey;return t.currentKey!==n||e._didTextUpdate}addRenderable(e,t){let n=this._getGpuText(e);if(e._didTextUpdate||n.currentKey!==e.styleKey){let t=e._autoResolution?this._renderer.resolution:e.resolution;(n.currentKey!==e.styleKey||e._resolution!==t)&&this._updateGpuText(e),e._didTextUpdate=!1,yt(n,e)}this._renderer.renderPipes.batch.addToBatch(n,t)}updateRenderable(e){let t=this._getGpuText(e);t._batcher.updateElement(t)}_updateGpuText(e){let t=this._getGpuText(e);t.texture&&this._renderer.canvasText.decreaseReferenceCount(t.currentKey),e._resolution=e._autoResolution?this._renderer.resolution:e.resolution,t.texture=this._renderer.canvasText.getManagedTexture(e),t.currentKey=e.styleKey}_getGpuText(e){return e._gpuData[this._renderer.uid]||this.initGpuText(e)}initGpuText(e){let t=new bt;return t.currentKey=`--`,t.renderable=e,t.transform=e.groupTransform,t.bounds={minX:0,maxX:1,minY:0,maxY:0},t.roundPixels=this._renderer._roundPixels|e._roundPixels,e._gpuData[this._renderer.uid]=t,this._managedTexts.add(e),t}onTextUnload(e){let t=e._gpuData[this._renderer.uid];if(!t)return;let{canvasText:n}=this._renderer;n.getReferenceCount(t.currentKey)>0?n.decreaseReferenceCount(t.currentKey):t.texture&&n.returnTexture(t.texture)}destroy(){this._managedTexts.destroy(),this._renderer=null}};xt.extension={type:[p.WebGLPipes,p.WebGPUPipes,p.CanvasPipes],name:`text`};var St=class{constructor(e,t){this._activeTextures={},this._renderer=e,this._retainCanvasContext=t}getTexture(e,t,n,r){typeof e==`string`&&(d(`8.0.0`,`CanvasTextSystem.getTexture: Use object TextOptions instead of separate arguments`),e={text:e,style:n,resolution:t}),e.style instanceof U||(e.style=new U(e.style)),typeof e.text!=`string`&&(e.text=e.text.toString());let{text:i,style:a,textureStyle:o,autoGenerateMipmaps:s}=e,c=e.resolution??this._renderer.resolution,{frame:l,canvasAndContext:u}=mt.getCanvasAndContext({text:i,style:a,resolution:c}),f=_e(u.canvas,l.width,l.height,c,s,o?.scaleMode);if(a.trim&&(l.pad(a.padding),f.frame.copyFrom(l),f.frame.scale(1/c),f.updateUvs()),a.filters){let e=this._applyFilters(f,a.filters);return this.returnTexture(f),mt.returnCanvasAndContext(u),e}return this._renderer.texture.initSource(f._source),this._retainCanvasContext||mt.returnCanvasAndContext(u),f}returnTexture(e){let t=e.source,r=t.resource;if(this._retainCanvasContext&&r?.getContext){let e=r.getContext(`2d`);e&&mt.returnCanvasAndContext({canvas:r,context:e})}t.resource=null,t.uploadMethodId=`unknown`,t.alphaMode=`no-premultiply-alpha`,n.returnTexture(e)}renderTextToCanvas(){d(`8.10.0`,`CanvasTextSystem.renderTextToCanvas: no longer supported, use CanvasTextSystem.getTexture instead`)}getManagedTexture(e){e._resolution=e._autoResolution?this._renderer.resolution:e.resolution;let t=e.styleKey;if(this._activeTextures[t])return this._increaseReferenceCount(t),this._activeTextures[t].texture;let n=this.getTexture({text:e.text,style:e.style,resolution:e._resolution,textureStyle:e.textureStyle,autoGenerateMipmaps:e.autoGenerateMipmaps});return this._activeTextures[t]={texture:n,usageCount:1},n}decreaseReferenceCount(e){let t=this._activeTextures[e];t&&(t.usageCount--,t.usageCount===0&&(this.returnTexture(t.texture),this._activeTextures[e]=null))}getReferenceCount(e){return this._activeTextures[e]?.usageCount??0}_increaseReferenceCount(e){this._activeTextures[e].usageCount++}_applyFilters(e,t){let n=this._renderer.renderTarget.renderTarget,r=this._renderer.filter.generateFilteredTexture({texture:e,filters:t});return this._renderer.renderTarget.bind({target:n,clear:!1}),r}destroy(){this._renderer=null;for(let e in this._activeTextures)this._activeTextures[e]&&this.returnTexture(this._activeTextures[e].texture);this._activeTextures=null}},Ct=class extends St{constructor(e){super(e,!0)}};Ct.extension={type:[p.CanvasSystem],name:`canvasText`};var wt=class extends St{constructor(e){super(e,!1)}};wt.extension={type:[p.WebGLSystem,p.WebGPUSystem],name:`canvasText`},y.add(Ct),y.add(wt),y.add(xt);var Tt=class extends Ae{constructor(...e){let t=je(e,`Text`);super(t,U),this.renderPipeId=`text`,t.textureStyle&&(this.textureStyle=t.textureStyle instanceof r?t.textureStyle:new r(t.textureStyle),vt(this.textureStyle)),this.autoGenerateMipmaps=t.autoGenerateMipmaps??C.defaultOptions.autoGenerateMipmaps}updateBounds(){let e=this._bounds,t=this._anchor,n=0,r=0;if(this._style.trim){let{frame:e,canvasAndContext:t}=mt.getCanvasAndContext({text:this.text,style:this._style,resolution:1});mt.returnCanvasAndContext(t),n=e.width,r=e.height}else{let e=H.measureText(this._text,this._style);n=e.width,r=e.height}e.minX=-t._x*n,e.maxX=e.minX+n,e.minY=-t._y*r,e.maxY=e.minY+r}},Et=new WeakMap;function Dt(e,t,n){let r=Et.get(e);if(r!==void 0)return r;if(r=null,e.floor&&e.floor.length===t*n){let i=new Float32Array(t*n);for(let t=0;t<i.length;t++)i[t]=(e.floor.charCodeAt(t)-48)/2;let a=new Uint8Array(t*n);for(let t of e.ramps??[])a[t]=1;r={nx:t,ny:n,ft:i,ramp:a}}return Et.set(e,r),r}function Ot(e,t,n){let r=e.ft[n]-e.ft[t];return Math.abs(r)>3&&!e.ramp[t]&&!e.ramp[n]?r:0}var kt=(e,t,n)=>e.cells[t]>=0&&e.cells[n]>=0&&(e.natural||e.cells[t]===e.cells[n]);function At(e,t,n,r){let{nx:i,ny:a}=e,o=r*i+n,s=0;for(let[c,l]of[[-1,0],[1,0],[0,-1],[0,1]]){let[u,d]=[n+c,r+l];u<0||d<0||u>=i||d>=a||!kt(t,o,d*i+u)||(s=Math.max(s,-Ot(e,o,d*i+u)))}return s}function jt(e,t,n){let r=t.cells[n];if(r<0)return 0;let i=t.rooms[r]?.raise_ft??0;return!e.ramp[n]&&e.ft[n]-i<=3?i:e.ft[n]}function Mt(e,t){let{nx:n,ny:r}=e,i=new Float32Array((n+1)*r),a=new Float32Array(n*(r+1));for(let o=0;o<r;o++)for(let r=0;r<n;r++){let s=o*n+r;r>0&&kt(t,s-1,s)&&!e.ramp[s-1]&&!e.ramp[s]&&(i[o*(n+1)+r]=e.ft[s]-e.ft[s-1]),o>0&&kt(t,s-n,s)&&!e.ramp[s-n]&&!e.ramp[s]&&(a[o*n+r]=e.ft[s]-e.ft[s-n])}return{v:i,h:a}}function Nt(e,t,n,r,i){let a=Dt(e,t,n),o=i*t+r;return a?a.ft[o]:e.rooms[e.cells[o]]?.raise_ft??0}function Pt(e,t,n,r,i){let a=Dt(e,t,n),o=a?At(a,e,r,i):0;return o<5?null:{cover:`${o>=10?`three-quarters`:`half`} cover from below`,note:`ledge, ${o} ft drop`}}var Ft=e=>!!e&&e.startsWith(`hidden`),It=new Set([`water_deep`,`chasm`]),Lt=new Set([`rope_bridge`,`stone_bridge`,`stepping_stone`]);function Rt(e,t,n,r){let i=e.levels[t],{nx:a,ny:o}=e,s=new Uint8Array(a*o);for(let e=0;e<a*o;e++){let t=i.cells[e]<0?null:i.rooms[i.cells[e]].kind;t===null||t===`roof`?s[e]=11:t===`open to below`&&(s[e]=2)}let c=new Uint8Array(a*o);i.furniture.forEach((e,t)=>{let n=e.blocks_move&&It.has(e.kind),i=0;if(e.blocks_move&&!n&&(i|=2),n)for(let t=e.y;t<e.y+e.h&&t<o;t++)for(let n=e.x;n<e.x+e.w&&n<a;n++)c[t*a+n]=1;e.blocks_move&&e.height_ft>=6&&(i|=1),!e.blocks_move&&!(e.hazard&&Ft(e.hazard)&&!r?.(t))&&(e.height_ft>=1||e.hazard)&&(i|=4);for(let t=e.y;t<e.y+e.h&&t<o;t++)for(let n=e.x;n<e.x+e.w&&n<a;n++)s[t*a+n]|=i});for(let e of i.furniture)if(Lt.has(e.kind))for(let t=e.y;t<e.y+e.h&&t<o;t++)for(let n=e.x;n<e.x+e.w&&n<a;n++)c[t*a+n]=0;for(let e=0;e<c.length;e++)c[e]&&(s[e]|=2);let l=Dt(i,a,o),u=l?new Float32Array(a*o):null;if(l&&u)for(let e=0;e<a*o;e++){if(i.cells[e]<0)continue;u[e]=jt(l,i,e);let[t,n]=[e%a,Math.floor(e/a)],r=t=>i.cells[t]>=0&&(i.natural||i.cells[t]===i.cells[e])&&l.ft[e]-l.ft[t]>0&&l.ft[e]-l.ft[t]<=3;(l.ramp[e]||t>0&&r(e-1)||t+1<a&&r(e+1)||n>0&&r(e-a)||n+1<o&&r(e+a))&&(s[e]|=4)}let d=(e,t)=>u&&e>=0&&t>=0&&e<a&&t<o?u[t*a+e]:NaN;for(let e of i.furniture)e.kind===`winder`&&e.x<a&&e.y<o&&(s[e.y*a+e.x]|=4);if(i.has_stairs&&!/^[uwk]:/.test(e.id)){let[t,n,r,i]=e.stairs;for(let e=n;e<n+i;e++)for(let n=t;n<t+r;n++)n<a&&e<o&&(s[e*a+n]|=4)}let f=new Uint8Array((a+1)*o),p=new Uint8Array(a*(o+1)),m=(e,t,n=1)=>{if(e[0]===t[0]){let r=Math.round(e[0]);for(let i=Math.round(Math.min(e[1],t[1]));i<Math.round(Math.max(e[1],t[1]));i++)i>=0&&i<o&&r>=0&&r<=a&&(f[i*(a+1)+r]||=n)}else{let r=Math.round(e[1]);for(let i=Math.round(Math.min(e[0],t[0]));i<Math.round(Math.max(e[0],t[0]));i++)i>=0&&i<a&&r>=0&&r<=o&&(p[r*a+i]||=n)}};for(let e of i.walls)!e.rail&&!e.arcade&&m(e.a,e.b);i.doors.forEach((e,t)=>e.kind!==`arch`&&n(t)&&m(e.a,e.b,e.kind===`portcullis`?2:1));let[h,g]=[a+4,o+4],_=new Uint8Array(h*g),v=(e,t)=>e>=0&&t>=0&&e<a&&t<o&&i.cells[t*a+e]>=0,y=(e,t)=>{let n=e[0]===t[0],[r,i,s]=n?[Math.round(e[0]),Math.round(Math.min(e[1],t[1])),Math.round(Math.max(e[1],t[1]))]:[Math.round(e[1]),Math.round(Math.min(e[0],t[0])),Math.round(Math.max(e[0],t[0]))];for(let e=i;e<s;e++){let[t,i,s,c]=n?[r-1,e,r,e]:[e,r-1,e,r],l=!v(t,i),[u,d]=l?[t,i]:v(s,c)?[NaN,NaN]:[s,c];if(Number.isNaN(u))continue;let[f,p]=n?[l?-1:1,0]:[0,l?-1:1];for(let e=0;e<2;e++){let[t,n]=[u+f*e,d+p*e];t>=-2&&n>=-2&&t<a+2&&n<o+2&&!v(t,n)&&(_[(n+2)*h+t+2]=1)}}};for(let e of i.doors)e.kind===`arch`&&y(e.a,e.b);for(let e of i.walls)e.arcade&&y(e.a,e.b);let b=_.some(e=>e===1),x=(e,t)=>e>=-2&&t>=-2&&e<a+2&&t<o+2&&_[(t+2)*h+e+2]?0:e<0||t<0||e>=a||t>=o?11:s[t*a+e];return{flags:x,elev:d,fill:(e,t,n,r,i,a)=>{a.fill(NaN);for(let a=0;a<r;a++)for(let r=0;r<n;r++)i[a*n+r]=x(e+r,t+a);if(u)for(let i=0;i<r;i++)for(let r=0;r<n;r++)a[i*n+r]=d(e+r,t+i)},wallW:(e,t)=>e>=0&&e<=a&&t>=0&&t<o&&f[t*(a+1)+e]===1,wallN:(e,t)=>e>=0&&e<a&&t>=0&&t<=o&&p[t*a+e]===1,barW:(e,t)=>e>=0&&e<=a&&t>=0&&t<o&&f[t*(a+1)+e]===2,barN:(e,t)=>e>=0&&e<a&&t>=0&&t<=o&&p[t*a+e]===2,bounds:b?[-2,-2,a+2,o+2]:[0,0,a,o]}}var zt=(e,t,n)=>{let[r,i]=[t-e.x0,n-e.y0];return r>=0&&i>=0&&r<e.w&&i<e.h&&e.bits[i*e.w+r]>0};function Bt(e,t,n,r,i){let a={x0:t,y0:n,w:r,h:i,flags:new Uint8Array(r*i),elev:new Float32Array(r*i),wv:new Uint8Array((r+1)*i),wh:new Uint8Array(r*(i+1))};if(e.fill)e.fill(t,n,r,i,a.flags,a.elev);else for(let o=0;o<i;o++)for(let i=0;i<r;i++)a.flags[o*r+i]=e.flags(t+i,n+o),a.elev[o*r+i]=e.elev(t+i,n+o);if(e.noWalls)return a;for(let o=0;o<i;o++)for(let i=0;i<=r;i++)a.wv[o*(r+1)+i]=+!!e.wallW(t+i,n+o);for(let o=0;o<=i;o++)for(let i=0;i<r;i++)a.wh[o*r+i]=+!!e.wallN(t+i,n+o);return a}function Vt(e,t,n){let{w:r,h:i,flags:a,elev:o,wv:s,wh:c}=e,l=t.x-e.x0,u=t.y-e.y0,d=t.range,f=Math.floor(l),p=Math.floor(u);if(f<0||p<0||f>=r||p>=i)return;n[p*r+f]=1;let m=o[p*r+f],h=Number.isNaN(m)?NaN:m+t.above,g=Math.max(240,Math.ceil(2*Math.PI*d*1.6));for(let e=0;e<g;e++){let t=(e+.5)/g*Math.PI*2,m=Math.cos(t),_=Math.sin(t),v=f,y=p,b=m>0?1:-1,x=_>0?1:-1,S=Math.abs(1/m),C=Math.abs(1/_),w=Math.abs(m)<1e-12?1/0:(m>0?v+1-l:l-v)*S,T=Math.abs(_)<1e-12?1/0:(_>0?y+1-u:u-y)*C,E=-1/0;for(;;){let e;if(w<T){if(e=w,s[y*(r+1)+(b>0?v+1:v)])break;v+=b,w+=S}else{if(e=T,c[(x>0?y+1:y)*r+v])break;y+=x,T+=C}if(e>d||v<0||y<0||v>=r||y>=i)break;let t=y*r+v,l=a[t];if(l&16)break;let u=!0;if(!Number.isNaN(h)){let n=o[t];if(!Number.isNaN(n)){let t=(n-h)/(e+.5);u=t>=E-.04,t>E&&(E=t)}}if(u&&(n[t]=1),l&9)break}}}function Ht(e,t,n,r){let i=(e,t)=>e>=r.x0&&t>=r.y0&&e<r.x0+r.w&&t<r.y0+r.h?(t-r.y0)*r.w+(e-r.x0):-1;for(let a of e.furniture){if(a.kind!==`niche`||!r.bits[i(a.x,a.y)])continue;let o=a.back===void 0?[[0,-1],[-1,0],[1,0],[0,1]]:[[[0,-1],[1,0],[0,1],[-1,0]][a.back]];for(let[s,c]of o){let[o,l]=[a.x+s,a.y+c];if(o>=0&&l>=0&&o<t&&l<n&&e.cells[l*t+o]>=0)continue;let u=i(o,l);u>=0&&(r.bits[u]=1);break}}}var Ut=2048;function Wt(e,t,n,r,i,a=!1){let o=i??(t.length?[t[0].x,t[0].y]:[0,0]),s=e=>Math.max(Math.abs(e.x-o[0]),Math.abs(e.y-o[1]));(e=>{let[t,n,r,i]=[1/0,1/0,-1/0,-1/0];for(let a of e)[t,n,r,i]=[Math.min(t,a.x-a.range),Math.min(n,a.y-a.range),Math.max(r,a.x+a.range),Math.max(i,a.y+a.range)];return(r-t)*(i-n)>Ut*Ut||!Number.isFinite(r-t)})(t)&&(t=t.filter(e=>Number.isFinite(e.x)&&Number.isFinite(e.y)&&s(e)<=Ut/2));let[c,l,u,d]=[1/0,1/0,-1/0,-1/0];for(let e of t)c=Math.min(c,Math.floor(e.x-e.range)),l=Math.min(l,Math.floor(e.y-e.range)),u=Math.max(u,Math.ceil(e.x+e.range),Math.floor(e.x)+1),d=Math.max(d,Math.ceil(e.y+e.range),Math.floor(e.y)+1);let f=e.bounds;if(f&&([c,l,u,d]=[Math.max(c,f[0]),Math.max(l,f[1]),Math.min(u,f[2]),Math.min(d,f[3])]),t.length&&(u-c)*(d-l)>Ut*Ut){let e=Ut/2;[c,l,u,d]=[Math.max(c,Math.floor(o[0]-e)),Math.max(l,Math.floor(o[1]-e)),Math.min(u,Math.ceil(o[0]+e)),Math.min(d,Math.ceil(o[1]+e))]}if(!t.length||u<=c||d<=l)return{x0:0,y0:0,w:0,h:0,bits:new Uint8Array};let[p,m]=[u-c,d-l],h=new Uint8Array(p*m);if(a){for(let e of t){let t=e.range*e.range+e.range,[n,r]=[Math.floor(e.x),Math.floor(e.y)];for(let n=Math.max(l,Math.floor(e.y-e.range));n<Math.min(d,Math.ceil(e.y+e.range));n++){let r=n+.5-e.y;for(let i=Math.max(c,Math.floor(e.x-e.range));i<Math.min(u,Math.ceil(e.x+e.range));i++){let a=i+.5-e.x;a*a+r*r<=t&&(h[(n-l)*p+(i-c)]=1)}}n>=c&&n<u&&r>=l&&r<d&&(h[(r-l)*p+(n-c)]=1)}return{x0:c,y0:l,w:p,h:m,bits:h}}let g=Bt(e,c,l,p,m),_=null;if(r){_=new Uint8Array(p*m);for(let e of n)Vt(g,e,_)}let v=new Uint8Array(p*m);for(let e of t){v.fill(0),Vt(g,e,v);for(let e=0;e<p*m;e++)v[e]&&(!_||_[e])&&(h[e]=1);if(_){let t=(e.size??1)/2,[n,r]=[Math.min(Math.floor(e.x),Math.floor(e.x-t+1e-6)),Math.min(Math.floor(e.y),Math.floor(e.y-t+1e-6))],[i,a]=[Math.max(n+1,Math.ceil(e.x+t-1e-6)),Math.max(r+1,Math.ceil(e.y+t-1e-6))];for(let e=Math.max(r,l);e<Math.min(a,d);e++)for(let t=Math.max(n,c);t<Math.min(i,u);t++)h[(e-l)*p+(t-c)]=1}}return{x0:c,y0:l,w:p,h:m,bits:h}}function Gt(e,t,n){let[r,i]=[Math.abs(e),Math.abs(t)];switch(n){case`chebyshev`:return Math.max(r,i);case`alternating`:return Math.max(r,i)+Math.floor(Math.min(r,i)/2);case`euclidean`:return Math.hypot(r,i);case`manhattan`:return r+i}}var Kt={ft:[5280,`mi`],feet:[5280,`mi`],foot:[5280,`mi`],yd:[1760,`mi`],yds:[1760,`mi`],m:[1e3,`km`],meters:[1e3,`km`],metres:[1e3,`km`]};function qt(e,t){let n=e*t.scale,r=t.unit,i=Kt[r.toLowerCase()];return i&&n>=i[0]&&([n,r]=[n/i[0],i[1]]),`${(n>=100?Math.round(n):Math.round(n*10)/10).toLocaleString()}${r?` ${r}`:``}`}function Jt(e,t,n){let r=qt(e,n),i=t===null?0:Math.abs(t)/5;return i<1?r:`${r}\n${t>0?`↑`:`↓`} ${qt(i,n)}`}function Yt(e,t,n){let[r,i]=[0,0];for(let a=1;a<e.length;a++){let[o,s]=e[a];t.flags(o,s)&4&&i++;let[c,l]=e[a-1];n&&o>=0&&s>=0&&c>=0&&l>=0&&o<n.nx&&c<n.nx&&s<n.ny&&l<n.ny&&(r+=Math.max(0,Ot(n,l*n.nx+c,s*n.nx+o)))}return[r>0?`climb ${r} ft`:``,i>0?`${i} difficult square${i===1?``:`s`}`:``].filter(Boolean).join(` · `)}function Xt(e,t,n){let[r,i]=[Math.abs(t[0]-e[0]),Math.abs(t[1]-e[1])],a=[],[o,s]=[Math.floor(e[0]),Math.floor(e[1])],[c,l]=[Math.floor(t[0]),Math.floor(t[1])],[u,d]=[Math.abs(c-o),Math.abs(l-s)],[f,p]=[Math.sign(c-o),Math.sign(l-s)],m=u-d;for(let e=u+d+2;e>0&&(a.push([o,s]),o!==c||s!==l);e--){let e=2*m;e>-d&&(m-=d,o+=f),e<u&&(m+=u,s+=p)}return{squares:a,dist:Gt(r,i,n.measure)}}function Zt(e){let t=Math.hypot(e.dx,e.dy);switch(e.kind){case`circle`:{let e=[];for(let n=0;n<64;n++)e.push(Math.cos(n/64*Math.PI*2)*t,Math.sin(n/64*Math.PI*2)*t);return e}case`rect`:return[0,0,e.dx,0,e.dx,e.dy,0,e.dy];case`line`:return[0,0,e.dx,e.dy];case`cone`:{if(t<1e-6)return[];let n=Math.atan2(e.dy,e.dx),r=Math.atan(.5),i=[0,0];for(let e=0;e<=16;e++){let a=n-r+2*r*e/16;i.push(Math.cos(a)*t,Math.sin(a)*t)}return i}}}function Qt(e,t){let n=Math.hypot(e.dx,e.dy);return e.kind===`circle`?`${qt(n,t)} radius`:e.kind===`rect`?`${qt(Math.abs(e.dx),t)} × ${qt(Math.abs(e.dy),t)}`:qt(n,t)}function $t(e,t){let n=[];for(let r=0;r<e.length;r+=2){let i=1/0;for(let n of t)i=Math.min(i,Math.max(Math.abs(e[r]-n.x),Math.abs(e[r+1]-n.y))-n.range);i<=8&&n.push({d:i,e:{x:e[r],y:e[r+1],above:2,range:8}})}return n.sort((e,t)=>e.d-t.d),n.slice(0,48).map(e=>e.e)}var en=`#version 300 es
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
`,tn=512,nn=new Map,rn=new Set,an=new Set;function on(e){return an.add(e),()=>an.delete(e)}var sn=e=>nn.has(e);function cn(e){return nn.get(e)||(rn.has(e)||(rn.add(e),un(e).then(t=>{nn.set(e,t),rn.delete(e);for(let t of an)t(e)})),null)}async function ln(e,t=tn){let n=typeof e==`string`?e:URL.createObjectURL(e);try{let e=new Image;e.decoding=`async`,e.src=n,await e.decode();let r=e.naturalWidth||t,i=e.naturalHeight||t,a=Math.min(1,t/Math.max(r,i)),o=document.createElement(`canvas`);o.width=Math.max(1,Math.round(r*a)),o.height=Math.max(1,Math.round(i*a));let s=o.getContext(`2d`);return s.imageSmoothingQuality=`high`,s.drawImage(e,0,0,o.width,o.height),o}finally{typeof e!=`string`&&URL.revokeObjectURL(n)}}async function un(e){try{let t=await xe(e);if(t)return l.from(await ln(t))}catch{}return fn()}var dn=null;function fn(){if(dn)return dn;let e=document.createElement(`canvas`);e.width=e.height=64;let t=e.getContext(`2d`);return t.fillStyle=`rgba(120, 96, 70, 0.55)`,t.strokeStyle=`#2b241d`,t.lineWidth=3,t.setLineDash([6,4]),t.beginPath(),t.arc(32,32,28,0,Math.PI*2),t.fill(),t.stroke(),t.fillStyle=`#f5ecd6`,t.font=`bold 34px Georgia, serif`,t.textAlign=`center`,t.textBaseline=`middle`,t.fillText(`?`,32,34),dn=l.from(e),dn}var pn=null,mn=null;function hn(){if(mn)return mn;let e=new Uint8Array(1048576);for(let t=0;t<262144;t++){let n=t^2654435769;n=Math.imul(n^n>>>16,2146121005),n=Math.imul(n^n>>>15,2221713035),n^=n>>>16,e[t*4]=n&255,e[t*4+1]=n>>>8&255}return mn=e}function gn(){return pn||(pn=new i({resource:hn(),width:512,height:512,format:`rgba8unorm`,alphaMode:`no-premultiply-alpha`,scaleMode:`linear`,addressMode:`repeat`}),pn)}function _n(e,t,n=96){let r=Math.max(1,Math.ceil(Math.sqrt(t.length))),i=Math.max(1,Math.ceil(t.length/r)),a=new k,o=new Map;t.forEach(({key:e,node:t},i)=>{let s=t.getLocalBounds();if(s.width<=0||s.height<=0)return;let c=(n-4)/Math.max(s.width,s.height),[l,u]=[s.width*c,s.height*c],[d,f]=[i%r*n+(n-l)/2,Math.floor(i/r)*n+(n-u)/2];t.scale.set(c),t.position.set(d-s.x*c,f-s.y*c),a.addChild(t),o.set(e,[Math.floor(d),Math.floor(f),Math.ceil(l),Math.ceil(u)])});let s=e.extract.canvas({target:a,frame:new x(0,0,r*n,i*n),resolution:1,clearColor:[0,0,0,0]});return a.destroy({children:!0}),{canvas:s,rects:o}}var vn=new WeakMap;function yn(e,t,n){let r=vn.get(e);r||vn.set(e,r=new Map);let i=r.get(t);return i||(i=new Promise((e,t)=>{let r=()=>{try{e(n())}catch(e){t(e)}};`requestIdleCallback`in window?requestIdleCallback(r,{timeout:500}):setTimeout(r,0)}),r.set(t,i),i.catch(()=>r.delete(t))),i}function bn(e,t,n){let r=e.getContext(`2d`),i=t.rects.get(n);if(!r||(r.clearRect(0,0,e.width,e.height),!i))return!1;let[a,o,s,c]=i,l=Math.min(e.width/s,e.height/c),[u,d]=[s*l,c*l];return r.drawImage(t.canvas,a,o,s,c,(e.width-u)/2,(e.height-d)/2,u,d),!0}var xn=2048,Sn=new WeakMap,Cn={moveTo:2,lineTo:2,quadraticCurveTo:4,bezierCurveTo:6,arc:3,arcTo:5,circle:3,ellipse:4,rect:4,roundRect:5};function wn(e,t){let n=new Proxy(e,{get(e,r,i){let a=Reflect.get(e,r,i);if(typeof a!=`function`)return a;let o=String(r);return(...r)=>{let i=r;if(o in Cn)i=r.map((e,n)=>n<Cn[o]&&typeof e==`number`?e*t:e);else if(o===`poly`)i=[r[0].map(e=>e*t),...r.slice(1)];else if(o===`setTransform`&&typeof r[0]==`number`)i=r.map((e,n)=>n>=4&&typeof e==`number`?e*t:e);else if(o===`stroke`&&r[0]&&typeof r[0]==`object`){let e=r[0];i=[{...e,width:(e.width??1)*t},...r.slice(1)]}let s=a.apply(e,i);return s===e?n:s}}});return n}var Tn=class e{renderer;pages=[];frames=new Map;pending=[];constructor(e){this.renderer=e}static for(t){let n=Sn.get(t);return n||Sn.set(t,n=new e(t)),n}static drop(e){Sn.delete(e)}get(e,t,n=[0,0]){let r=this.frames.get(e);if(r)return r;let i=new L;t(wn(i,64));let a=i.getLocalBounds();if(a.width<=0||a.height<=0)return i.destroy(),null;let[o,s]=[Math.floor(a.x)-2,Math.floor(a.y)-2],[c,u]=[Math.ceil(a.width)+4,Math.ceil(a.height)+4];if(c>xn-8||u>xn-8)return i.destroy(),null;let[d,f,p]=this.place(c,u);i.position.set(f-o,p-s),this.pending.push({page:d,g:i});let m={texture:new l({source:d.rt.source,frame:new x(f,p,c,u)}),x:o/64-n[0],y:s/64-n[1]};return this.frames.set(e,m),m}flush(){if(!this.pending.length)return;let e=new Map;for(let{page:t,g:n}of this.pending){let r=e.get(t);r?r.push(n):e.set(t,[n])}this.pending=[];for(let[t,n]of e){let e=new k;e.addChild(...n),this.renderer.render({container:e,target:t.rt,clear:!1,transform:new v}),t.rt.source.updateMipmaps(),e.destroy({children:!0})}}place(e,t){let n=Math.ceil(e/8)*8+8,r=Math.ceil(t/8)*8+8,i=this.pages[this.pages.length-1];if(i&&i.x+n>xn&&(i.x=0,i.y+=i.rowH,i.rowH=0),!i||i.y+r>xn){let e=ue.create({width:xn,height:xn,resolution:1,autoGenerateMipmaps:!0,mipLevelCount:4});this.renderer.render({container:new k,target:e,clear:!0}),i={rt:e,x:0,y:0,rowH:0},this.pages.push(i)}let a=[i,i.x,i.y];return i.x+=n,i.rowH=Math.max(i.rowH,r),a}};function En(e,t,n,r,i){let a=0;n[0]=0,r[0]=-1/0,r[1]=1/0;for(let i=1;i<t;i++){if(e[i]>=0x56bc75e2d63100000&&e[n[a]]>=0x56bc75e2d63100000)continue;let t=(e[i]+i*i-(e[n[a]]+n[a]*n[a]))/(2*i-2*n[a]);for(;t<=r[a];)a--,t=(e[i]+i*i-(e[n[a]]+n[a]*n[a]))/(2*i-2*n[a]);a++,n[a]=i,r[a]=t,r[a+1]=1/0}a=0;for(let o=0;o<t;o++){for(;r[a+1]<o;)a++;let t=o-n[a];i[o]=t*t+e[n[a]]}}function Dn(e,t,n,r,i,a,o,s){let[c,l]=[(a+8)*r,(o+8)*r],u=new Float32Array(c*l).fill(0x56bc75e2d63100000),d=(i-4)*r;for(let r=0;r<l;r++){let i=r+d;if(!(i<0||i>=n))for(let n=0;n<c;n++){let a=n+d;a>=0&&a<t&&e[i*t+a]>.5&&(u[r*c+n]=0)}}for(let e=0;e<o;e++)for(let t=0;t<a;t++)if(s(t,e))for(let n=(e+4)*r;n<(e+4+1)*r;n++)u.fill(0,n*c+(t+4)*r,n*c+(t+4+1)*r);let f=Math.max(c,l),p=new Float32Array(f),m=new Float32Array(f),h=new Int32Array(f),g=new Float32Array(f+1);for(let e=0;e<c;e++){for(let t=0;t<l;t++)p[t]=u[t*c+e];En(p,l,h,g,m);for(let t=0;t<l;t++)u[t*c+e]=m[t]}let _=new Uint8Array(c*l),v=255/(8*r);for(let e=0;e<l;e++){let t=e*c;for(let e=0;e<c;e++)p[e]=u[t+e];En(p,c,h,g,m);for(let e=0;e<c;e++)_[t+e]=Math.min(255,Math.sqrt(m[e])*v+.5)|0}return _}var W={Plain:0,Dwarven:1,Ashlar:2,Basalt:3,Dusty:4,Brick:5,Marble:6,Earth:7,Natural:8},G=(e,t,n,r)=>({style:e,stone:t,coping:n,rock:r,feel:0,tint:[1,1,1]}),On=G(W.Plain,[.58,.55,.5],[.56,.53,.48],[.28,.27,.25]),kn=G(W.Dwarven,[.64,.56,.45],[.6,.52,.41],[.29,.26,.22]),An=G(W.Ashlar,[.52,.54,.57],[.5,.52,.55],[.27,.28,.3]),jn=G(W.Basalt,[.4,.32,.34],[.38,.27,.27],[.27,.23,.24]),Mn=G(W.Dusty,[.68,.64,.56],[.7,.66,.58],[.42,.4,.36]),Nn=G(W.Dusty,[.72,.68,.58],[.74,.7,.6],[.42,.4,.36]),Pn=G(W.Brick,[.5,.5,.42],[.46,.5,.36],[.26,.29,.23]),Fn=G(W.Marble,[.6,.59,.57],[.72,.7,.67],[.29,.29,.3]),In=G(W.Earth,[.52,.45,.36],[.5,.41,.31],[.45,.38,.3]),Ln=G(W.Natural,[.58,.55,.5],[.56,.53,.48],[.29,.27,.245]),Rn=G(W.Natural,[.58,.55,.5],[.56,.53,.48],[.3,.26,.22]),zn=G(W.Natural,[.58,.55,.5],[.56,.53,.48],[.26,.225,.21]),Bn=G(W.Dwarven,[.52,.47,.42],[.48,.43,.38],[.26,.225,.21]),Vn=G(W.Basalt,[.5,.42,.38],[.46,.36,.32],[.26,.225,.21]),Hn={...G(W.Natural,[.58,.55,.5],[.56,.53,.48],[.6,.7,.8]),feel:4},Un=[{rock:[.25,.3,.215],tint:[.9,1,.86]},{rock:[.36,.3,.215],tint:[1.1,.99,.8]},{rock:[.3,.325,.36],tint:[.92,.99,1.07]}];function Wn(e,t,n=0){let r=Gn(e,t);if(e!==`cave`||n<1||n>3||r.feel===4)return r;let i=Un[n-1];return{...r,rock:i.rock,tint:i.tint,feel:n}}function Gn(e,t){if(e===`sewer`)return Pn;switch(t){case`dwarven_hall`:return kn;case`collapsed_fortress`:return An;case`cult_sanctum`:return jn;case`ossuary`:case`catacombs`:return Nn;case`crypt`:case`tomb`:return Mn;case`temple`:case`sunken_temple`:case`wizard_lair`:return Fn;case`goblin_warren`:case`bandit_hideout`:return In;case`ice`:return Hn;case`forge`:return Bn;case`fire_temple`:return Vn}return e===`catacombs`?Nn:e===`crypt`?Mn:e===`cave`?Ln:e===`mine`?Rn:e===`lava tube`?zn:On}function Kn(e){let t=0;for(let n=0;n<e.length;n++){let[r,i]=e[n],[a,o]=e[(n+1)%e.length];t+=r*o-a*i}return t}var qn=e=>Kn(e)<0?e.reverse():e;function Jn(e){let t=[];for(let n of e){let e=t[t.length-1];(!e||Math.abs(e[0]-n[0])+Math.abs(e[1]-n[1])>1e-6)&&t.push(n)}for(;t.length>1&&Math.abs(t[0][0]-t[t.length-1][0])+Math.abs(t[0][1]-t[t.length-1][1])<=1e-6;)t.pop();return t}function Yn(e,t){let n=e;for(let e=0;e<t.length&&n.length;e++){let r=t[e],i=t[(e+1)%t.length],a=e=>(i[0]-r[0])*(e[1]-r[1])-(i[1]-r[1])*(e[0]-r[0]),o=n;n=[];for(let e=0;e<o.length;e++){let t=o[e],r=o[(e+1)%o.length],[i,s]=[a(t),a(r)];if(i>=0&&n.push(t),i>=0!=s>=0){let e=i/(i-s);n.push([t[0]+(r[0]-t[0])*e,t[1]+(r[1]-t[1])*e])}}}return n.length>=3?n:[]}function Xn(e,t,n){let[r,i]=[0,1],a=[t[0]-e[0],t[1]-e[1]];for(let t=0;t<n.length;t++){let o=n[t],s=n[(t+1)%n.length],c=(s[0]-o[0])*(e[1]-o[1])-(s[1]-o[1])*(e[0]-o[0]),l=(s[0]-o[0])*a[1]-(s[1]-o[1])*a[0];if(Math.abs(l)<1e-12){if(c<0)return null;continue}let u=-c/l;if(l>0?r=Math.max(r,u):i=Math.min(i,u),r>i)return null}return i-r>1e-6?[r,i]:null}function Zn(e,t,n){let r=[[0,1]];for(let i of n){let n=Xn(e,t,i);n&&(r=r.flatMap(([e,t])=>{if(n[1]<=e||n[0]>=t)return[[e,t]];let r=[];return n[0]>e&&r.push([e,n[0]]),n[1]<t&&r.push([n[1],t]),r}))}let i=n=>[e[0]+(t[0]-e[0])*n,e[1]+(t[1]-e[1])*n];return r.filter(([e,t])=>t-e>1e-4).map(([e,t])=>[i(e),i(t)])}function Qn(e,t,n){let r=[e[0]-t[0]*4,e[1]-t[1]*4],i=[e[0]+t[0]*4,e[1]+t[1]*4],a=Xn(r,i,n);if(!a)return null;let o=[r[0]+(i[0]-r[0])*a[1],r[1]+(i[1]-r[1])*a[1]];return{at:o,tangent:er(o,n)}}function $n(e,t,n){return Qn(e,[-t[0],-t[1]],n)}function er(e,t,n=.35){let r=1/0,i=0,a=0,o=!1,s=t.length,c=e=>{let n=t[(e%s+s)%s],r=t[((e+1)%s+s)%s],i=Math.hypot(r[0]-n[0],r[1]-n[1])||1;return[(r[0]-n[0])/i,(r[1]-n[1])/i]};for(let n=0;n<s;n++){let c=t[n],l=t[(n+1)%s],[u,d]=[l[0]-c[0],l[1]-c[1]],f=u*u+d*d;if(f<1e-12)continue;let p=Math.max(0,Math.min(1,((e[0]-c[0])*u+(e[1]-c[1])*d)/f)),m=Math.hypot(c[0]+u*p-e[0],c[1]+d*p-e[1]);m<r&&([r,i,a,o]=[m,n,(p>.5?1-p:p)*Math.sqrt(f),p>.5])}let l=c(i),u=a>=n?null:c(o?i+1:i-1);if(!u)return l;let[d,f]=[l[0]+u[0],l[1]+u[1]],p=Math.hypot(d,f)||1;return[d/p,f/p]}function tr(e,t){return er(e,t.reduce((t,n)=>Math.abs(K(e,n))<Math.abs(K(e,t))?n:t,t[0]))}function nr(e,t=.12){let n=[];for(let r=0;r<e.length;r++){let i=e[r],a=e[(r+1)%e.length],o=Math.hypot(a[0]-i[0],a[1]-i[1]);if(o<1e-9)continue;let s=Math.max(1,Math.ceil(o/t)),c=[(a[1]-i[1])/o,-(a[0]-i[0])/o];for(let e=0;e<s;e++){let t=[i[0]+(a[0]-i[0])*e/s,i[1]+(a[1]-i[1])*e/s],r=[i[0]+(a[0]-i[0])*(e+1)/s,i[1]+(a[1]-i[1])*(e+1)/s];n.push({a:t,b:r,out:c})}}return n}function rr(e,t){let n=[],r=null;for(let i=0;i<e.length;i++){if(!t(i)){r=null;continue}r||(r=[e[i].a],n.push(r)),r.push(e[i].b)}if(n.length>1&&t(0)&&t(e.length-1)){let e=n.shift();n[n.length-1].push(...e.slice(1))}return n}function ir(e){let[t,n,r]=[Math.min(e.a[0],e.b[0]),Math.min(e.a[1],e.b[1]),Math.max(e.a[0],e.b[0])];return t===r?[[t-1,n],[t,n]]:[[t,n-1],[t,n]]}function K(e,t){let n=1/0;for(let r=0;r<t.length;r++){let i=t[r],a=t[(r+1)%t.length],o=Math.hypot(a[0]-i[0],a[1]-i[1]);o<1e-12||(n=Math.min(n,((a[0]-i[0])*(e[1]-i[1])-(a[1]-i[1])*(e[0]-i[0]))/o))}return n}var ar=(e,t)=>t.reduce((t,n)=>Math.max(t,K(e,n)),-1/0),or=(e,t)=>t.map(t=>Yn(e,t)).filter(e=>e.length);function sr(e,t,n){return cr(n.map(n=>Xn(e,t,n)).filter(e=>!!e))}function cr(e){e.sort((e,t)=>e[0]-t[0]);let t=[];for(let n of e){let e=t[t.length-1];e&&n[0]<=e[1]+1e-6?e[1]=Math.max(e[1],n[1]):t.push([n[0],n[1]])}return t}function lr(e,t,n){let r=sr([e[0]-t[0]*4,e[1]-t[1]*4],[e[0]+t[0]*4,e[1]+t[1]*4],n).map(([e,t])=>[(e-.5)*2*4,(t-.5)*2*4]);if(!r.length)return null;let i=(r.find(([e,t])=>e<=1e-6&&t>=-1e-6)??r.filter(([,e])=>e<0).pop()??r[0])[1],a=[e[0]+t[0]*i,e[1]+t[1]*i];return{t:i,tangent:er(a,n.reduce((e,t)=>Math.abs(K(a,t))<Math.abs(K(a,e))?t:e,n[0]))}}function ur(e,t,n){let r=lr(e,t,n);if(r&&Math.abs(r.t)<=.75)return{at:[e[0]+t[0]*r.t,e[1]+t[1]*r.t],t:r.t,tangent:r.tangent};let i=null,a=1/0;for(let r of n)for(let o=0;o<r.length;o++){let s=r[o],c=r[(o+1)%r.length],[l,u]=[c[0]-s[0],c[1]-s[1]],d=l*l+u*u;if(d<1e-12)continue;let f=Math.max(0,Math.min(1,((e[0]-s[0])*l+(e[1]-s[1])*u)/d)),p=[s[0]+l*f,s[1]+u*f];if(n.some(e=>e!==r&&K(p,e)>1e-4))continue;let m=Math.hypot(p[0]-e[0],p[1]-e[1]);m<a&&(a=m,i={at:p,t:(p[0]-e[0])*t[0]+(p[1]-e[1])*t[1],tangent:er(p,r)})}return i}var dr=(e,t)=>t.reduce((t,n)=>Math.abs(K(e,n))<Math.abs(K(e,t))?n:t,t[0]);function fr(e,t){let n=[e[1],-e[0]];return n[0]*t[0]+n[1]*t[1]<0?[-n[0],-n[1]]:n}function pr(e,t,n,r,i){let a=Qn(t,n,e)??Qn(r,i,e);return a?Math.max(0,(t[0]-a.at[0])*n[0]+(t[1]-a.at[1])*n[1]):null}function mr(e,t,n){let r=Xn(e,t,n);return r&&r[1]<1-1e-9?[e[0]+(t[0]-e[0])*r[1],e[1]+(t[1]-e[1])*r[1]]:t}function hr(e,t,n,r,i){let a=[-t[1],t[0]],o=e;for(let e=0;e<6;e++){let e=[-1,1].flatMap(e=>[-1,1].map(i=>[o[0]+t[0]*n*e+a[0]*r*i,o[1]+t[1]*n*e+a[1]*r*i])),s=-q-Math.min(...e.map(e=>ar(e,i)));if(s<=1e-4)break;o=[o[0]+a[0]*(s+.001),o[1]+a[1]*(s+.001)]}return o}function gr(e,t){let n=[],r=e;for(let e=0;e<t.length&&r.length;e++){let i=t[e],a=t[(e+1)%t.length],o=_r(r,a,i);o.length&&n.push(o),r=_r(r,i,a)}return n}function _r(e,t,n){let r=e=>(n[0]-t[0])*(e[1]-t[1])-(n[1]-t[1])*(e[0]-t[0]),i=[];for(let t=0;t<e.length;t++){let n=e[t],a=e[(t+1)%e.length],[o,s]=[r(n),r(a)];if(o>=0&&i.push(n),o>=0!=s>=0){let e=o/(o-s);i.push([n[0]+(a[0]-n[0])*e,n[1]+(a[1]-n[1])*e])}}return i.length>=3&&Math.abs(Kn(i))>1e-9?i:[]}function vr(e,t){let n=[];for(let r=0;r<e.length;r++){let i=e[r],a=e[(r+1)%e.length],o=Math.hypot(a[0]-i[0],a[1]-i[1]);if(o<1e-9)continue;let s=[(i[0]+a[0])/2,(i[1]+a[1])/2];t.some(t=>t!==e&&K(s,t)>1e-4)||n.push({a:i,b:a,n:[(a[1]-i[1])/o,-(a[0]-i[0])/o]})}return n}function yr(e,t,n){let r=e.map(e=>e[0]),i=e.map(e=>e[1]),a=2*Math.abs(n),o=[[Math.min(...r)-a,Math.min(...i)-a],[Math.max(...r)+a,Math.min(...i)-a],[Math.max(...r)+a,Math.max(...i)+a],[Math.min(...r)-a,Math.max(...i)+a]],s=new Set(vr(e,t).map(e=>e.a));for(let t=0;t<e.length&&o.length;t++){let r=e[t],i=e[(t+1)%e.length],a=Math.hypot(i[0]-r[0],i[1]-r[1]);if(a<1e-9)continue;let c=s.has(r)?n:0,l=[(i[1]-r[1])/a,-(i[0]-r[0])/a];o=_r(o,[r[0]+l[0]*c,r[1]+l[1]*c],[i[0]+l[0]*c,i[1]+l[1]*c])}return o}function br(e){if(e.length<8)return!1;let t=[e.reduce((e,t)=>e+t[0],0)/e.length,e.reduce((e,t)=>e+t[1],0)/e.length],n=e.map(e=>Math.hypot(e[0]-t[0],e[1]-t[1])),r=Math.max(...n);return r>0&&r-Math.min(...n)<=.15*r}var q=.225,xr=e=>e!==void 0&&e>=3&&e<=6,Sr=e=>e!==void 0&&e>=1&&e<=7,Cr=1-Math.SQRT1_2,wr=e=>e>=3?.75:.5,Tr=(e,t)=>{let n=Math.min(e/2,t-1);return n<1?0:n},Er=e=>Math.max(3,Math.min(16,Math.round(e*4)));function Dr(e,t){let[n,r,i,a]=e,[o,s]=[i-n,a-r];if(t===1){let e=Math.min(o,s)/2,t=[],c=Er(e),l=[[i-e,r+e,-Math.PI/2],[i-e,a-e,0],[n+e,a-e,Math.PI/2],[n+e,r+e,Math.PI]];for(let[n,r,i]of l)for(let a=0;a<=c;a++)t.push([n+e*Math.cos(i+a/c*(Math.PI/2)),r+e*Math.sin(i+a/c*(Math.PI/2))]);return Jn(t)}if(t===2||t===7){let e=t===2?Cr*Math.min(o,s):wr(Math.min(o,s));return[[n+e,r],[i-e,r],[i,r+e],[i,a-e],[i-e,a],[n+e,a],[n,a-e],[n,r+e]]}if(xr(t)){let e=t===3||t===5?o:s,c=t===3||t===5?s:o,l=Tr(e,c),u=[];if(l<=0)u.push([0,0],[e,0]);else{let t=2*Er(Math.max(l,e/2));for(let n=0;n<=t;n++){let r=Math.PI+n/t*Math.PI;u.push([e/2+e/2*Math.cos(r),l+l*Math.sin(r)])}}return u.push([e,c],[0,c]),qn(Jn(u.map(([e,o])=>t===3?[n+e,r+o]:t===5?[n+e,a-o]:t===6?[n+o,r+e]:[i-o,r+e])))}return null}function Or(e,t,n){let r=e.rooms.map(()=>null);for(let i=0;i<n;i++)for(let n=0;n<t;n++){let a=e.cells[i*t+n];if(a<0)continue;let o=r[a];r[a]=o?[Math.min(o[0],n),Math.min(o[1],i),Math.max(o[2],n+1),Math.max(o[3],i+1)]:[n,i,n+1,i+1]}return r}var kr=q+.5,Ar=[[-1,0],[0,-1],[1,0],[0,1]],jr=new Set([`corridor`,`minstrels' gallery`,`mural passage`]),Mr=[...Ar,[-1,-1],[1,-1],[1,1],[-1,1]],Nr=e=>e.flatMap(e=>e),Pr=(e,t)=>[[e,t],[e+1,t],[e+1,t+1],[e,t+1]];function Fr(e,t){let n=new Uint8Array(t);for(let r of e)for(let e=0;e<t;e++)r.cells[e]>=0&&(n[e]=1);return n}function Ir(e,t,n,r){let i=e.rooms[n].shape;return Dr(r,i)}function Lr(e){let t=e.flat().slice().sort((e,t)=>e[0]-t[0]||e[1]-t[1]);if(t.length<3)return null;let n=(e,t,n)=>(t[0]-e[0])*(n[1]-e[1])-(t[1]-e[1])*(n[0]-e[0]),r=e=>{let t=[];for(let r of e){for(;t.length>=2&&n(t[t.length-2],t[t.length-1],r)<=1e-9;)t.pop();t.push(r)}return t.pop(),t},i=qn([...r(t),...r(t.slice().reverse())]);if(i.length<3)return null;let a=i.map(e=>e[0]),o=i.map(e=>e[1]);for(let t=Math.min(...o);t<=Math.max(...o);t+=.1)for(let n=Math.min(...a);n<=Math.max(...a);n+=.1)if(K([n,t],i)>.02&&!e.some(e=>K([n,t],e)>=-.02))return null;return i}function Rr(e,t,n,r,i){let a=!!e?.length;if(!t.rooms.some(e=>Sr(e.shape))&&!a)return null;let o=a?e.map(e=>e.map(e=>[e[0],e[1]])):[[[0,0],[n,0],[n,r],[0,r]]],s=n+2,c=(e,t)=>(t+1)*s+e+1,l=(e,i)=>e>=0&&i>=0&&e<n&&i<r?t.cells[i*n+e]:-1,u=Or(t,n,r),d=a?o.map(e=>yr(e,o,-q)):o,f=(e,i)=>{for(let a=0;a<r;a++)for(let r=0;r<n;r++){let o=K([r+.5,a+.5],e);if(t.cells[a*n+r]===i?o<=0:o>.03)return!1}return!0},p=t.rooms.map((e,r)=>{let i=u[r],s=i&&Sr(e.shape)?Ir(t,n,r,i):null;if(!s)return null;if(a&&e.shape===1&&o.length===1&&br(o[0])&&d[0].length&&f(d[0],r))return d[0];let c=d.map(e=>Yn(s,e)).filter(e=>e.length).sort((e,t)=>Math.abs(Kn(t))-Math.abs(Kn(e)));if(c.length>1){let e=Lr(d.filter(e=>Yn(s,e).length)),t=e?Yn(s,e):[];if(t.length)return t}return c[0]??null});t.rooms.forEach((e,n)=>{let r=u[n];if(e.kind!==`open to below`||e.shape!==1||!r||!p[n])return;let i=new Map;for(let e=r[1];e<r[3];e++)for(let t=r[0];t<r[2];t++)if(l(t,e)===n)for(let[r,a]of Ar){let o=l(t+r,e+a);o>=0&&o!==n&&i.set(o,(i.get(o)??0)+1)}let a=[...i].sort((e,t)=>t[1]-e[1]||e[0]-t[0])[0]?.[0];if(a===void 0||!jr.has(t.rooms[a].kind)||p[a])return;let o=Dr([r[0]-1,r[1]-1,r[2]+1,r[3]+1],1),s=o?d.map(e=>Yn(o,e)).filter(e=>e.length).sort((e,t)=>Math.abs(Kn(t))-Math.abs(Kn(e)))[0]:void 0;s&&(p[a]=s)});let m=e=>e>=0&&!!p[e]?.length,h=new Int32Array(s*(r+2)).fill(-1);for(let e=-1;e<=r;e++)for(let t=-1;t<=n;t++){let s=l(t,e);if(s>=0){h[c(t,e)]=s;continue}let u=t>=0&&e>=0&&t<n&&e<r;if(!a){u&&i[e*n+t]&&(h[c(t,e)]=-2);continue}if(!or(Pr(t,e),o).length)continue;let d=-2;if(!(u&&i[e*n+t])&&ar([t+.5,e+.5],o)<=kr)for(let[n,r]of Mr){let i=l(t+n,e+r);if(i>=0){d=m(i)?-2:i;break}}h[c(t,e)]=d}let g=new Int32Array(n*r).fill(-1),_=new Map;for(let e of t.doors){if(e.kind===`secret`)continue;let[t,r]=ir(e),[i,a]=[l(t[0],t[1]),l(r[0],r[1])];i<0||a<0||i===a||(m(i)&&!m(a)&&_.set(t[1]*n+t[0],a),m(a)&&!m(i)&&_.set(r[1]*n+r[0],i))}for(let e=0;e<r;e++)for(let t=0;t<n;t++){let r=l(t,e);if(!m(r))continue;let i=_.get(e*n+t)??-2;for(let[n,a]of Ar){let o=l(t+n,e+a);if(i!==-2)break;o>=0&&o!==r&&!m(o)&&(i=o)}g[e*n+t]=i}return{nx:n,ny:r,parts:o,real:a,owner:h,under:g,polys:p}}function zr(e,t,n){let r=!1;for(let{seg:n,clip:i}of t){let[t,a]=n;for(let n of sr(t,a,i))e.moveTo(t[0]+(a[0]-t[0])*n[0],t[1]+(a[1]-t[1])*n[0]).lineTo(t[0]+(a[0]-t[0])*n[1],t[1]+(a[1]-t[1])*n[1]),r=!0}r&&e.stroke(n)}var Br=(e,t,n)=>t>=0&&n>=0&&t<e.nx&&n<e.ny&&e.under[n*e.nx+t]!==-1?e.under[n*e.nx+t]:e.owner[(n+1)*(e.nx+2)+t+1];function Vr(e,t,n,r,i,a){let{nx:o,ny:s,parts:c,polys:l}=t,u=[];for(let n=-1;n<=s;n++)for(let a=-1;a<=o;a++){let o=Br(t,a,n);if(!(o<0||r(o)<0)){for(let t of or(Pr(a,n),c))e.poly(Nr(t)).fill(r(o));for(let e of i(a,n,r(o)))u.push({seg:e,clip:c})}}zr(e,u,{width:.03,color:0,alpha:.25});let d=[];l.forEach((t,n)=>{if(!t?.length||r(n)<0)return;e.poly(Nr(t)).fill(r(n));let a=t.map(e=>e[0]),o=t.map(e=>e[1]);for(let e=Math.floor(Math.min(...o));e<Math.ceil(Math.max(...o));e++)for(let o=Math.floor(Math.min(...a));o<Math.ceil(Math.max(...a));o++)for(let a of i(o,e,r(n)))d.push({seg:a,clip:[t]})}),zr(e,d,{width:.03,color:0,alpha:.25}),a?.();let f=[];for(let e=0;e<s;e++)for(let t=0;t<o;t++){let i=n.cells[e*o+t];if(i<0||r(i)<0)continue;let a=l[i]?.length?[l[i]]:c,s=Pr(t,e);for(let e=0;e<4;e++)f.push({seg:[s[e],s[(e+1)%4]],clip:a})}zr(e,f,{width:.04,color:0,alpha:.35})}var Hr=.045,Ur=(e,t)=>[...Jr(e),...t?qr(e,t):[]];function Wr(e,t,n,r){if(!t.length)return;if(n===`tone`){for(let n of t)e.poly(Nr(n),!0);e.fill(r);return}let i=e=>`${Math.round(e[0]*1e4)},${Math.round(e[1]*1e4)}`,a=new Map;for(let e of t)for(let t=0;t<e.length;t++){let[n,r]=[e[t],e[(t+1)%e.length]],[o,s]=[i(n),i(r)];if(o===s)continue;let c=o<s?`${o};${s}`:`${s};${o}`;a.set(c,a.has(c)?null:[n,r])}let o=new Map;for(let e of a.values())if(e)for(let[t,n]of[e,[e[1],e[0]]]){let e=i(t),r=o.get(e);r?r.push([t,n]):o.set(e,[[t,n]])}let s=new Set,c=e=>{for(let t of o.get(e)??[]){let n=(o.get(i(t[1]))??[]).find(t=>i(t[1])===e&&!s.has(t));if(!s.has(t)&&n)return s.add(t).add(n),t}return null},l=!1;for(let t of o.keys())for(let n=c(t);n;n=c(t)){let t=[n[0],n[1]];for(let e=c(i(n[1]));e;e=c(i(e[1])))t.push(e[1]);if(t.length>3&&i(t[0])===i(t[t.length-1]))e.poly(Nr(t.slice(0,-1)),!0);else{e.moveTo(t[0][0],t[0][1]);for(let n=1;n<t.length;n++)e.lineTo(t[n][0],t[n][1])}l=!0}l&&e.stroke({width:Hr*2,color:r,cap:`square`,join:`miter`})}var Gr=.58,Kr=48;function qr(e,t){let n=e.disc;if(!n)return[];let r=[],i=(e,t)=>[n.c[0]+Math.cos(e)*t,n.c[1]+Math.sin(e)*t];for(let a=0;a<Kr;a++){let[o,s]=[a/Kr*Math.PI*2,(a+1)/Kr*Math.PI*2],c=i((o+s)/2,(n.r0+n.r)/2),[l,u]=[Math.floor(c[0]),Math.floor(c[1])],d=l>=0&&u>=0&&l<e.nx&&u<e.ny?t.cells[u*e.nx+l]:-1;if(d>0||d===0&&!e.polys[0])continue;let f=n.r0*.995;r.push([i(o,f),i(s,f),i(s,n.r),i(o,n.r)])}return r}function Jr(e){let{nx:t,ny:n,parts:r,polys:i}=e,a=i.filter(e=>!!e?.length).map(e=>({p:e,box:[Math.min(...e.map(e=>e[0])),Math.min(...e.map(e=>e[1])),Math.max(...e.map(e=>e[0])),Math.max(...e.map(e=>e[1]))]})),o=[],s=e.disc,c=s?Array.from({length:Kr},(e,t)=>[s.c[0]+Math.cos(t/Kr*Math.PI*2)*s.r,s.c[1]+Math.sin(t/Kr*Math.PI*2)*s.r]):null;for(let i=-1;i<=n;i++)for(let s=-1;s<=t;s++){if(Br(e,s,i)!==-2)continue;let l=or(Pr(s,i),r);for(let{p:e,box:t}of a)t[0]<s+1&&t[2]>s&&t[1]<i+1&&t[3]>i&&(l=l.flatMap(t=>gr(t,e)));c&&s>=0&&i>=0&&s<t&&i<n&&e.under[i*t+s]!==-1&&(l=l.map(e=>Yn(e,c)).filter(e=>e.length)),o.push(...l)}return o}function Yr(e,t,n){let{nx:r,ny:i}=e,a=e=>e[0]>=0&&e[1]>=0&&e[0]<r&&e[1]<i?t.cells[e[1]*r+e[0]]:-1,[o,s]=ir(n),[c,l]=[a(o),a(s)],u=[(n.a[0]+n.b[0])/2,(n.a[1]+n.b[1])/2],d=[s[0]-o[0],s[1]-o[1]],f=Math.hypot(n.b[0]-n.a[0],n.b[1]-n.a[1])*.45,p={rooms:n.rooms,out:c<0||l<0,a:n.a,b:n.b,moved:!1},m=(e,t)=>({a:[e[0]-t[0]*f,e[1]-t[1]*f],b:[e[0]+t[0]*f,e[1]+t[1]*f]});if(p.out){let t=c>=0?c:l,n=c>=0?d:[-d[0],-d[1]],r=[Math.abs(n[1]),Math.abs(n[0])],i=e.real?ur(u,n,e.parts):{at:u,t:0,tangent:r};if(!i)return p;let a=i.tangent,o=i.at,s=fr(a,n),h=e.polys[t]?.length?pr(e.polys[t],o,s,u,n):null;if(h!==null&&(e.real||h>.245)){let n=[o[0]-s[0]*h,o[1]-s[1]*h],r=[o[0]+s[0]*q,o[1]+s[1]*q],i=m(n,a),c=m(r,a);if(e.real){let t=yr(dr(o,e.parts),e.parts,q);[c.a,c.b]=[mr(i.a,c.a,t),mr(i.b,c.b,t)]}return{...p,...i,moved:!0,outer:o,inner:n,threshold:[i.a,i.b,c.b,c.a],room:t}}return Math.hypot(o[0]-u[0],o[1]-u[1])<1e-6?{...p,outer:o}:{...p,...m(hr(o,a,f,.06,e.parts),a),moved:!0,outer:o}}let h=Xr(e.polys,t,n,r,i);return h?{...p,...h,moved:!0,inner:[(h.a[0]+h.b[0])/2,(h.a[1]+h.b[1])/2]}:p}function Xr(e,t,n,r,i){let a=e=>e[0]>=0&&e[1]>=0&&e[0]<r&&e[1]<i?t.cells[e[1]*r+e[0]]:-1,[o,s]=ir(n),[c,l]=[a(o),a(s)];if(c<0||l<0)return null;let u=[(n.a[0]+n.b[0])/2,(n.a[1]+n.b[1])/2],d=[s[0]-o[0],s[1]-o[1]],f=Math.hypot(n.b[0]-n.a[0],n.b[1]-n.a[1])*.45;for(let[t,n]of[[l,d],[c,[-d[0],-d[1]]]]){let r=e[t],i=r?.length?$n(u,n,r):null;if(i)return{a:[i.at[0]-i.tangent[0]*f,i.at[1]-i.tangent[1]*f],b:[i.at[0]+i.tangent[0]*f,i.at[1]+i.tangent[1]*f]}}return null}function Zr(e,t){let{nx:n,ny:r}=e,i=e=>e[0]>=0&&e[1]>=0&&e[0]<n&&e[1]<r?t.cells[e[1]*n+e[0]]:-1,a=[];for(let[n,r,o,s]of t.windows){let[t,c]=ir({a:[n,r],b:[o,s]}),[l,u]=i(t)>=0?[i(t),[c[0]-t[0],c[1]-t[1]]]:[i(c),[t[0]-c[0],t[1]-c[1]]];if(l<0)continue;let d=[(n+o)/2,(r+s)/2],f=e.real?ur(d,u,e.parts):{at:d,t:0,tangent:[Math.abs(u[1]),Math.abs(u[0])]};if(!f)continue;let p=f.at,m=f.tangent,h=fr(m,u),g=e.polys[l],_=Math.max(q,(g?.length?pr(g,p,h,d,u):null)??.225);if(_+.225<.5){a.push({at:hr(p,m,.3,.09,e.parts),tangent:m,room:l});continue}let v=[p[0]-h[0]*_,p[1]-h[1]*_],y=[p[0]-h[0]*q,p[1]-h[1]*q],b=[[v[0]-m[0]*.32,v[1]-m[1]*.32],[v[0]+m[0]*.32,v[1]+m[1]*.32],[y[0]+m[0]*.16,y[1]+m[1]*.16],[y[0]-m[0]*.16,y[1]-m[1]*.16]];a.push({at:p,tangent:m,room:l,inner:v,splay:b})}return a}function Qr(e,t){if(t<=0)return e;let n=e.slice();for(let e of[0,1]){let[r,i]=e?[n.length-1,n.length-2]:[0,1],[a,o]=[n[r],n[i]],s=Math.hypot(o[0]-a[0],o[1]-a[1]);if(s<=t*2)return null;n[r]=[a[0]+(o[0]-a[0])*t/s,a[1]+(o[1]-a[1])*t/s]}return n}function $r(e,t,n,r){let i=0;for(let n of t.rings)e.poly(Nr(n),!0),i++;for(let r of t.runs){let t=Qr(r,n);if(t){e.moveTo(t[0][0],t[0][1]);for(let n=1;n<t.length;n++)e.lineTo(t[n][0],t[n][1]);i++}}i&&e.stroke(r)}function ei(e,t,n,r){let{nx:i,ny:a,owner:o,polys:s,parts:c}=e,l=i+2,u=(e,t)=>o[(t+1)*l+e+1],d=(e,n)=>e>=0&&n>=0&&e<i&&n<a&&t.cells[n*i+e]>=0&&!!s[t.cells[n*i+e]]?.length,f=new Set(t.doors.map(e=>`${Math.min(e.a[0],e.b[0])},${Math.min(e.a[1],e.b[1])},${e.a[0]===e.b[0]?`v`:`h`}`));for(let e of t.walls){if(!e.rail)continue;let t=e.a[0]===e.b[0],[n,r]=t?[Math.min(e.a[1],e.b[1]),Math.max(e.a[1],e.b[1])]:[Math.min(e.a[0],e.b[0]),Math.max(e.a[0],e.b[0])];for(let i=n;i<r;i++)f.add(t?`${e.a[0]},${i},v`:`${i},${e.a[1]},h`)}let p=s.filter(e=>!!e?.length),m=e=>e>=0&&t.rooms[e]?.kind===`roof`,h=[];for(let e of[!1,!0]){let t=e?a:i;for(let n=0;n<=(e?i:a);n++){let r=null;for(let i=-1;i<=t+1;i++){let[a,o]=e?[[n-1,i],[n,i]]:[[i,n-1],[i,n]],s=e?`${n},${i},v`:`${i},${n},h`;i<=t&&(()=>{let[e,t]=[u(a[0],a[1]),u(o[0],o[1])];return e>=0&&t>=0&&e!==t&&!m(e)&&!m(t)&&!d(a[0],a[1])&&!d(o[0],o[1])&&!f.has(s)})()?r??=i:r!==null&&(h.push(e?[[n,r],[n,i]]:[[r,n],[i,n]]),r=null)}}}let g={rings:[],runs:[]};for(let[e,t]of h){let n=n=>[e[0]+(t[0]-e[0])*n,e[1]+(t[1]-e[1])*n];for(let r of sr(e,t,c))for(let[e,t]of Zn(n(r[0]),n(r[1]),p))g.runs.push([e,t])}let _=(e,t)=>t.some(t=>Math.hypot(t[0]-e[0],t[1]-e[1])<.45),v=e=>[(e.a[0]+e.b[0])/2,(e.a[1]+e.b[1])/2],y={rings:[],runs:[]};s.forEach((i,a)=>{if(!i?.length||t.rooms[a].kind===`open to below`)return;let o=[...n.filter(e=>(e.rooms[0]===a||e.rooms[1]===a)&&e.inner).map(e=>({at:e.inner,half:Math.hypot(e.b[0]-e.a[0],e.b[1]-e.a[1])/2})),...r.filter(e=>e.room===a&&e.inner).map(e=>({at:e.inner,half:.32}))],s=e=>o.some(t=>Math.hypot(t.at[0]-e[0],t.at[1]-e[1])<t.half),l=nr(i),u=t=>!s(v(l[t]))&&(e.real||ar(v(l[t]),c)>.02);l.every((e,t)=>u(t))?y.rings.push(i):y.runs.push(...rr(l,u))});let b={rings:[],runs:[]},x=[],S=(e,t,n,r,i=0)=>{$r(e,g,0,{width:t,color:r,cap:`square`}),$r(e,y,i,{width:t,color:r,cap:`butt`,join:`miter`}),n>0&&$r(e,b,i,{width:n,color:r,cap:`butt`,join:`miter`})};if(!e.real)return{kept:x,paint:S};let C=n.filter(e=>e.out&&e.outer).map(e=>e.outer),w=t.walls.filter(e=>e.arcade),T=e=>w.some(t=>{let[n,r]=[t.b[0]-t.a[0],t.b[1]-t.a[1]],i=n*n+r*r||1,a=((e[0]-t.a[0])*n+(e[1]-t.a[1])*r)/i;return a>0&&a<1&&Math.abs((e[0]-t.a[0])*r-(e[1]-t.a[1])*n)/Math.sqrt(i)<.6});return c.forEach((e,t)=>{let n=nr(e),r=e=>!_(v(n[e]),C)&&!T(v(n[e]))&&!c.some((r,i)=>i!==t&&K(v(n[e]),r)>1e-4);n.every((e,t)=>r(t))?b.rings.push(e):b.runs.push(...rr(n,r)),x.push(...n.filter((e,t)=>r(t)))}),{kept:x,paint:S}}function ti(e,t,n,r){e.poly(Nr(t)).fill(n),e.moveTo(t[1][0],t[1][1]).lineTo(t[2][0],t[2][1]).moveTo(t[3][0],t[3][1]).lineTo(t[0][0],t[0][1]).stroke({width:Hr*1.5,color:r,cap:`butt`})}function ni(e,t,n){let r=new Uint8Array(t*n),i=[],a=e.rooms.map(()=>null);if(!e.rooms.some(e=>e.shape))return{index:r,shapes:i,caverns:!1,polys:a};let o=Or(e,t,n),s=new Map;e.rooms.forEach((n,r)=>{let c=o[r];c&&Sr(n.shape)&&i.length<253?(s.set(r,i.length+1),i.push({box:c,shape:n.shape,room:r}),a[r]=Ir(e,t,r,c)):c&&n.shape===255&&s.set(r,255)});let c=!1;for(let i=0;i<t*n;i++){let t=e.cells[i],n=t>=0?s.get(t):void 0;n!==void 0&&(r[i]=n,c||=n===255)}for(let i of e.doors)if(i.kind!==`secret`)for(let[e,a]of ir(i))e>=0&&a>=0&&e<t&&a<n&&r[a*t+e]!==255&&(r[a*t+e]=0);let l=new Uint8Array(t*n);for(let e=0;e<t*n;e++){if(r[e]===0)continue;let[i,a]=[e%t,Math.floor(e/t)];for(let e=Math.max(0,a-1);e<=Math.min(n-1,a+1);e++)for(let n=Math.max(0,i-1);n<=Math.min(t-1,i+1);n++)l[e*t+n]=1}for(let e=0;e<t*n;e++)l[e]&&r[e]===0&&(r[e]=254);return{index:r,shapes:i,caverns:c,polys:a}}var ri=e=>e===0||e===254,ii=new WeakMap;function ai(e,t){let n=ii.get(e);n||ii.set(e,n=new Map);let r=n.get(t);if(r)return r;let i=e.levels[t];if(/^[uwk]:/.test(e.id)){let{polys:t}=ni(i,e.nx,e.ny),n=t.some(e=>e)?i.doors.map(n=>n.kind===`secret`?Xr(t,i,n,e.nx,e.ny):null):[];r={plan:null,doors:n.some(e=>e)?i.doors.map((e,t)=>{let r=n[t];return r?{a:r.a,b:r.b,rooms:e.rooms,out:!1,moved:!0,inner:[(r.a[0]+r.b[0])/2,(r.a[1]+r.b[1])/2]}:{a:e.a,b:e.b,rooms:e.rooms,out:!1,moved:!1}}):null}}else{let n=e.outlines;if(e.outlines&&e.outlines.length>1){let t=e.outlines.map(e=>e.map(e=>[e[0],e[1]])),r=new Set;for(let n=0;n<e.nx*e.ny;n++){if(i.cells[n]<0)continue;let a=[n%e.nx+.5,Math.floor(n/e.nx)+.5],o=t.flatMap((e,t)=>K(a,e)>0?[t]:[]);o.length===1&&r.add(o[0])}n=e.outlines.filter((e,t)=>r.has(t))}let a=Rr(n,i,e.nx,e.ny,Fr(e.levels,e.nx*e.ny)),o=a&&!a.real&&e.id.startsWith(`t:`)?a.polys[0]:null;if(a&&o&&i.rooms[0]?.shape===1&&o.length>=8){let e=o.map(e=>e[0]),t=o.map(e=>e[1]),n=(Math.max(...e)-Math.min(...e)+Math.max(...t)-Math.min(...t))/4;a.disc={c:[(Math.min(...e)+Math.max(...e))/2,(Math.min(...t)+Math.max(...t))/2],r0:n,r:n+Gr}}let s=a?i.doors.map(e=>Yr(a,i,e)):null,c=si(e,t);s?.forEach((e,t)=>{if(!c||i.doors[t].kind!==`front`)return;let n=[(e.a[0]+e.b[0])/2,(e.a[1]+e.b[1])/2],[r,a]=c.south,o=Math.hypot(n[0]-c.c[0],n[1]-c.c[1])||1;if(((n[0]-c.c[0])*r+(n[1]-c.c[1])*a)/o<.6)return;let l=[c.c[0]+r*c.r,c.c[1]+a*c.r],[u,d]=[l[0]-n[0],l[1]-n[1]],f=Math.hypot(e.b[0]-e.a[0],e.b[1]-e.a[1])/2,p=(e.b[0]-e.a[0])*-a+(e.b[1]-e.a[1])*r>=0?[-a,r]:[a,-r],m=e=>[e[0]+u,e[1]+d];s[t]={...e,a:[l[0]-p[0]*f,l[1]-p[1]*f],b:[l[0]+p[0]*f,l[1]+p[1]*f],outer:e.outer&&m(e.outer),inner:e.inner&&m(e.inner),threshold:e.threshold?.map(m),moved:!0}}),r={plan:a,doors:s}}return n.set(t,r),r}var oi=new Set([`yurt`,`felt hall`,`felt sanctuary`,`felt common room`]);function si(e,t){let n=e.levels[t],r=e.outlines;if(!n||!r||r.length!==1||r[0].length<8||!n.rooms.some(e=>oi.has(e.kind)))return null;let i=r[0].length,a=[r[0].reduce((e,t)=>e+t[0],0)/i,r[0].reduce((e,t)=>e+t[1],0)/i],o=r[0].reduce((e,t)=>e+Math.hypot(t[0]-a[0],t[1]-a[1]),0)/i,s=Math.hypot(e.axis[1],e.across[1])||1;return{c:a,r:o,south:[e.axis[1]/s,e.across[1]/s]}}var ci=(e,t)=>ai(e,t).plan,li=(e,t)=>ai(e,t).doors;function ui(e,t,n){let r=e.walls.filter(e=>!e.exterior);if(!e.rooms.some(e=>Sr(e.shape)))return r.map(e=>[e.a,e.b]);let{index:i,polys:a}=ni(e,t,n),o=(r,o)=>r>=0&&o>=0&&r<t&&o<n&&!ri(i[o*t+r])&&i[o*t+r]!==255?a[e.cells[o*t+r]]:null,s=[];for(let e of r){let t=e.a[0]===e.b[0],[n,r]=t?[Math.min(e.a[1],e.b[1]),Math.max(e.a[1],e.b[1])]:[Math.min(e.a[0],e.b[0]),Math.max(e.a[0],e.b[0])];for(let i=n;i<r;i++){let[n,r]=t?[[e.a[0],i],[e.a[0],i+1]]:[[i,e.a[1]],[i+1,e.a[1]]],[a,c]=t?[o(e.a[0]-1,i),o(e.a[0],i)]:[o(i,e.a[1]-1),o(i,e.a[1])];if(!a||!c){s.push([n,r]);continue}for(let[e,t]of sr(n,r,[a,c]))s.push([[n[0]+(r[0]-n[0])*e,n[1]+(r[1]-n[1])*e],[n[0]+(r[0]-n[0])*t,n[1]+(r[1]-n[1])*t]])}}return s}var di=5,fi=1,pi=.9,mi=.1,hi=.25,gi=2,_i=63.5,vi=.4,yi=20,bi={water_shallow:0,water_deep:1,chasm:2,rubble_slope:3},xi=new Set([`dungeon`,`crypt`,`catacombs`,`deep dungeons`]);function Si(e){return e===`cave`?1:e===`lava tube`?.85:e===`mine`?.45:xi.has(e)?0:.06}function Ci(e,t,n){return t===`ring corridor`?10:t===`sewer tunnel`||t===`service passage`?3:n===`ice`?9:e===`cave`?0:n===`goblin_warren`||n===`bandit_hideout`?2:t===`boss chamber`?5:n===`cult_sanctum`?6:n===`temple`||n===`sunken_temple`||n===`wizard_lair`?7:n===`dwarven_hall`||n===`labyrinth`?8:e===`lava tube`?1:e===`mine`?2:e===`crypt`||e===`catacombs`?11:4}function wi(e,t,n){let r=new Uint8Array(t*n);if(!Dt(e,t,n))return r;for(let i=0;i<e.rooms.length;i++){if(e.rooms[i].kind!==`boss chamber`)continue;let a=0,o=0;for(let r=0;r<t*n;r++)e.cells[r]===i&&(a++,Nt(e,t,n,r%t,Math.floor(r/t))>3&&o++);if(o*5<=a*2)continue;let s=a=>e.cells[a]===i&&!r[a]&&Nt(e,t,n,a%t,Math.floor(a/t))<.5,c=new Uint8Array(t*n);for(let e=0;e<t*n;e++){if(c[e]||!s(e))continue;let i=[e];c[e]=1;for(let e=0;e<i.length;e++){let r=i[e],a=r%t;for(let e of[a>0?r-1:-1,a+1<t?r+1:-1,r-t,r+t])e>=0&&e<t*n&&!c[e]&&s(e)&&(c[e]=1,i.push(e))}if(i.length>=4)for(let e of i)r[e]=1}}return r}function J(e,t,n,r){let i=Math.ceil(r*2.5),a=new Float32Array(2*i+1),o=0;for(let e=-i;e<=i;e++)o+=a[e+i]=Math.exp(-(e*e)/(2*r*r));for(let e=0;e<a.length;e++)a[e]/=o;let s=new Float32Array(t*n),c=new Float32Array(t*n);for(let r=0;r<n;r++){let n=r*t;for(let r=0;r<t;r++){let o=0;if(r>=i&&r<t-i)for(let t=-i;t<=i;t++)o+=e[n+r+t]*a[t+i];else for(let s=-i;s<=i;s++){let c=r+s;c>=0&&c<t&&(o+=e[n+c]*a[s+i])}s[n+r]=o}}for(let e=0;e<n;e++){let r=e*t;for(let o=-i;o<=i;o++){let l=e+o;if(l<0||l>=n)continue;let u=l*t,d=a[o+i];for(let e=0;e<t;e++)c[r+e]+=s[u+e]*d}}return c}function Ti(e,t,n,r=0){let i=t+2*r,a=new Uint8Array(i*(n+2*r)),o=(e,o)=>{for(let s=Math.max(-r,o-1);s<=Math.min(n+r-1,o+1);s++)for(let n=Math.max(-r,e-1);n<=Math.min(t+r-1,e+1);n++)a[(s+r)*i+n+r]=1};for(let r=0;r<n;r++)for(let n=0;n<t;n++)e.cells[r*t+n]>=0&&o(n,r);for(let[t,n]of e.rim??[])o(t,n);return a}function Ei([e,t,n,r,i],a,o){let[s,c]=[n-e,r-t],l=Math.max(0,Math.min(1,((a-e)*s+(o-t)*c)/Math.max(s*s+c*c,1e-9))),[u,d]=[a-e-l*s,o-t-l*c],f=Math.max(Math.hypot(u,d),1e-9);return[f-i,u/f,d/f]}function Di(e,t,n){let r=e[0],i=e[1],a=e[2]-r,o=e[3]-i,s=Math.max(0,Math.min(1,((t-r)*a+(n-i)*o)/Math.max(a*a+o*o,1e-9))),c=t-r-s*a,l=n-i-s*o;return Math.max(Math.hypot(c,l),1e-9)-e[4]<=0}var Oi=64,ki=.1,Ai=2.6,ji=.5;function Mi(e,t,n,r,i,a){let[o,s]=[n+2*i,r+2*i],c=Array(o*s);e.forEach((e,t)=>{let a=e[4]+1,s=Math.max(-i,Math.floor(Math.min(e[0],e[2])-a)),l=Math.max(-i,Math.floor(Math.min(e[1],e[3])-a)),u=Math.min(n+i-1,Math.floor(Math.max(e[0],e[2])+a)),d=Math.min(r+i-1,Math.floor(Math.max(e[1],e[3])+a));for(let n=l;n<=d;n++)for(let r=s;r<=u;r++){if(Ei(e,r+.5,n+.5)[0]>.75)continue;let a=(n+i)*o+r+i;(c[a]??=[]).push(t)}});let l=(e,t)=>{let[n,r]=[Math.floor(e)+i,Math.floor(t)+i];return n>=0&&r>=0&&n<o&&r<s?r*o+n:-1},u=(n,r)=>{let i=l(n,r);i>=0&&t[i]&&!(c[i]??[]).some(t=>Ei(e[t],n,r)[0]<-.001)&&a(n,r)};e.forEach(([e,t,n,r,i])=>{let a=Math.hypot(n-e,r-t);if(a>1e-6){let[o,s]=[-(r-t)/a*i,(n-e)/a*i],c=Math.ceil(a/mi);for(let i=0;i<=c;i++){let[a,l]=[e+(n-e)*i/c,t+(r-t)*i/c];u(a+o,l+s),u(a-o,l-s)}}let o=Math.ceil(2*Math.PI*i/mi);for(let a=0;a<o;a++){let s=a*2*Math.PI/o,[c,l]=[Math.cos(s)*i,Math.sin(s)*i];u(e+c,t+l),u(n+c,r+l)}});let d=Math.round(1/mi);for(let n=0;n+1<s;n++)for(let r=0;r+1<o;r++){let s=n*o+r;for(let[l,u,f]of[[s+1,1,0],[s+o,0,1]]){if(t[s]===t[l])continue;let[o,p]=u?[r+1-i,n-i]:[r-i,n+1-i],m=c[t[s]?s:l]??[];for(let t=0;t<=d;t++){let[n,r]=[o+f*t/d,p+u*t/d];m.some(t=>Ei(e[t],n,r)[0]<0)&&a(n,r)}}}}function Ni(e,t,n,r,i,a,o,s){let c=1.025,[l,u]=[c*c,5],d=new Float32Array(o*s).fill(l);Mi(e,t,r,i,a,(e,t)=>{let[n,r]=[(e+a)*4-.5,(t+a)*4-.5],[i,c]=[Math.max(0,Math.round(n)-u),Math.max(0,Math.round(r)-u)],[l,f]=[Math.min(o-1,Math.round(n)+u),Math.min(s-1,Math.round(r)+u)];for(let e=c;e<=f;e++){let t=(e-r)/4;for(let r=i;r<=l;r++){let i=(r-n)/4,a=i*i+t*t;a<d[e*o+r]&&(d[e*o+r]=a)}}});let f=new Float32Array(o*s);for(let e=0;e<o*s;e++)n[e]&&(f[e]=Math.max(0,Math.min(1,(Math.sqrt(d[e])-pi)/hi+.5)));return f}function Pi(e,t,n,r,i,a){let o=(e.paths??[]).filter(e=>Ei(e,i,a)[0]<=2.65),s=(i,a)=>{let[s,c]=[Math.floor(i),Math.floor(a)];if(s>=0&&c>=0&&s<t&&c<n){let n=c*t+s,i=e.cells[n];if(i>=0&&e.rooms[i].kind!==`sewer tunnel`)return!0;if(!r[n])return!1}for(let e of o)if(Di(e,i,a))return!0;return!1},c=s(i,a),l=null,u=Ai;for(let e=0;e<Oi;e++){let[r,d]=[Math.cos(e/Oi*Math.PI*2),Math.sin(e/Oi*Math.PI*2)];for(let e=ki;e<u;e+=ki){if(s(i+r*e,a+d*e)===c)continue;let[f,p]=[e-ki,e];for(let e=0;e<6;e++){let e=(f+p)/2;s(i+r*e,a+d*e)===c?f=e:p=e}let[m,h]=[i+r*p,a+d*p],g=null;for(let e of o){let t=Ei(e,m,h);Math.abs(t[0])<.02&&(!g||Math.abs(t[0])<Math.abs(g[0]))&&(g=t)}g&&p<u&&m>=ji&&h>=ji&&m<=t-ji&&h<=n-ji&&(u=p,l={x:m,y:h,dx:g[1],dy:g[2]});break}}return l}var Fi=[.958,.287];function Ii(e,t){let n=e*Fi[0]+t*Fi[1],r=Fi[0]*t-Fi[1]*e,i=n<0?-1:1;return Math.max(0,Math.min(1,Math.atan2(r*i,n*i)/Math.PI+.5))}var Li=2.2;function Ri(e,t,n,r,i,a){let o=new Map;for(let[e,n,r,i]of t)for(let[t,a]of[[e,n],[r,i]]){let e=`${Math.round(t*20)},${Math.round(a*20)}`,n=o.get(e);n?n.n++:o.set(e,{x:t,y:a,n:1})}let s=new Set,c=[...o.values()].filter(e=>e.n!==2).map(e=>[e.x,e.y]);for(let t of e.furniture)t.kind===`outfall`&&c.push([t.x+t.w/2,t.y+t.h/2]);for(let[e,t]of c){let[a,o]=[Math.max(0,Math.floor(e-Li)),Math.max(0,Math.floor(t-Li))],[c,l]=[Math.min(n-1,Math.floor(e+Li)),Math.min(r-1,Math.floor(t+Li))];for(let r=o;r<=l;r++)for(let o=a;o<=c;o++){let a=r*n+o;if(i[a*4]!==3||i[a*4+3]===0)continue;let c=Math.round(255*Math.max(0,1-Math.hypot(o+.5-e,r+.5-t)/Li));i[a*4+2]=Math.max(c,s.has(a)?i[a*4+2]:0),s.add(a)}}for(let e=0;e<n*r;e++)(i[e*4+3]===0||i[e*4]===3)&&(i[e*4+2]=(s.has(e)?i[e*4+2]:0)&248|a&7)}var zi=8,Bi=new WeakMap;function Vi(e,t){let n=e.levels[t];if(!n)return[];let r=n.furniture.filter(e=>e.kind===`lava`),i=`${e.nx}x${e.ny}:${r.map(e=>`${e.x},${e.y},${e.w},${e.h}`).join(`;`)}`,a=Bi.get(n);if(a&&a.key===i)return a.pts;let{nx:o,ny:s}=e,c=[];if(r.length){let e=new Uint8Array(o*s);for(let t of r)for(let n=Math.max(0,t.y);n<Math.min(s,t.y+Math.max(1,t.h));n++)for(let r=Math.max(0,t.x);r<Math.min(o,t.x+Math.max(1,t.w));r++)e[n*o+r]=1;let t=(t,n)=>t>=0&&n>=0&&t<o&&n<s&&!e[n*o+t];for(let n=0;n*zi<s;n++)for(let r=0;r*zi<o;r++){let[i,a]=[Math.min(s,(n+1)*zi),Math.min(o,(r+1)*zi)],[l,u,d]=[0,0,0];for(let s=n*zi;s<i;s++)for(let n=r*zi;n<a;n++)e[s*o+n]&&(t(n-1,s)||t(n+1,s)||t(n,s-1)||t(n,s+1))&&(l++,u+=n,d+=s);if(!l)continue;let[f,p]=[u/l,d/l],[m,h,g]=[1/0,0,0];for(let t=n*zi;t<i;t++)for(let n=r*zi;n<a;n++){if(!e[t*o+n])continue;let r=(n-f)**2+(t-p)**2;r<m&&([m,h,g]=[r,n,t])}c.push(h+.5,g+.5)}}return Bi.set(n,{key:i,pts:c}),c}function Hi(e,t,n,r){let i=4*(t+n),a=new Float32Array(t*n);for(let o=0;o<t*n;o++)a[o]=e[o]===r?i:0;let o=Math.SQRT2;for(let e=0;e<n;e++)for(let n=0;n<t;n++){let r=e*t+n,i=a[r];n>0&&(i=Math.min(i,a[r-1]+1)),e>0&&(i=Math.min(i,a[r-t]+1),n>0&&(i=Math.min(i,a[r-t-1]+o)),n<t-1&&(i=Math.min(i,a[r-t+1]+o))),a[r]=i}for(let e=n-1;e>=0;e--)for(let r=t-1;r>=0;r--){let i=e*t+r,s=a[i];r<t-1&&(s=Math.min(s,a[i+1]+1)),e<n-1&&(s=Math.min(s,a[i+t]+1),r<t-1&&(s=Math.min(s,a[i+t+1]+o)),r>0&&(s=Math.min(s,a[i+t-1]+o))),a[i]=s}return a}function Ui(e,t){let n=e.levels[t],{nx:r,ny:i}=e,a=n.paths??[],o=a.length?di:0,s=o*4,[c,l]=[(r+2*o)*4,(i+2*o)*4],u=new Float32Array(c*l),d=new Float32Array(c*l),f=new Float32Array(c*l),p=new Float32Array(c*l),m=new Float32Array(c*l).fill(.5),h=new Uint8Array(r*i),g=new Uint8Array(r*i),_=0;for(let e of n.furniture)if(e.kind===`sewage`||e.kind===`lava`){let t=e.kind===`lava`&&(e.w>1||e.h>1);for(let n=e.y;n<Math.min(i,e.y+(t?e.h:1));n++)for(let i=e.x;i<Math.min(r,e.x+(t?e.w:1));i++)(t?g:h)[n*r+i]=1;_=e.kind===`sewage`?1:2}let v=new Uint8Array(r*i*4),y=wi(n,r,i),{index:b,shapes:x,caverns:S}=ni(n,r,i),C=!1;for(let t=0;t<i;t++)for(let o=0;o<r;o++){let l=t*r+o,m=n.cells[l];if(m<0)continue;let _=n.rooms[m];v[l*4]=_.shape===255?0:y[l]?12:Ci(e.function,_.kind,e.theme),v[l*4+1]=b[l],v[l*4+2]=m*37&255,v[l*4+3]=255;let x=(!a.length||_.kind!==`sewer tunnel`)&&ri(b[l]),S=Math.min(1,Nt(n,r,i,o,t)/yi);S>0&&(C=!0);for(let e=t*4;e<(t+1)*4;e++){let t=(e+s)*c+s;for(let e=o*4;e<(o+1)*4;e++)x&&(u[t+e]=1),d[t+e]=h[l],f[t+e]=g[l],p[t+e]=S}}if(a.length){let t=Ti(n,r,i,o),s=r+2*o,f=new Float32Array(c*l),p=new Float32Array(c*l).fill(1/0);for(let[e,n,r,i,u]of a){let a=r-e,d=i-n,h=Math.max(a*a+d*d,1e-9),g=u*u,_=Ii(a,d),v=Math.max(0,Math.floor((Math.min(e,r)-u+o)*4)),y=Math.max(0,Math.floor((Math.min(n,i)-u+o)*4)),b=Math.min(c-1,Math.ceil((Math.max(e,r)+u+o)*4)),x=Math.min(l-1,Math.ceil((Math.max(n,i)+u+o)*4));for(let r=y;r<=x;r++){let i=(r+.5)/4-o,l=(Math.floor(i)+o)*s+o;for(let s=v;s<=b;s++){let u=(s+.5)/4-o;if(!t[l+Math.floor(u)])continue;let v=Math.max(0,Math.min(1,((u-e)*a+(i-n)*d)/h)),y=u-e-v*a,b=i-n-v*d,x=y*y+b*b;x>g||(f[r*c+s]=1,x<p[r*c+s]&&(p[r*c+s]=x,m[r*c+s]=_))}}}_=1,d.set(Ni(a,t,f,r,i,o,c,l));for(let e=0;e<c*l;e++)f[e]&&(u[e]=1);Ri(n,a,r,i,v,e.stone??0)}let w=xi.has(e.function)?u:J(u,c,l,(n.natural?.42:a.length?.22:.14)*4),T=d;if(_===1&&(T=J(d,c,l,1.2)),_===2){if(T=J(d,c,l,2.4).map(e=>Math.min(1,e*1.7)),g.includes(1)){let e=J(f,c,l,1.2);T=T.map((t,n)=>Math.max(t,e[n]))}let e=new Uint8Array(c*l);for(let t=0;t<c*l;t++)e[t]=+(d[t]>0||f[t]>0);let t=Hi(e,c,l,1),n=Hi(e,c,l,0),r=new Float32Array(c*l);for(let i=0;i<c*l;i++)r[i]=(e[i]?t[i]-.5:.5-n[i])/4;let i=J(r,c,l,1);for(let e=0;e<c*l;e++)m[e]=.5+Math.max(-4,Math.min(4,i[e]))/8}let E=C?J(p,c,l,1.2):p,D=o?fi:0,O=(o-D)*4,[k,A]=[c-2*O,l-2*O],j=new Uint8Array(k*A*4);for(let e=0;e<A;e++)for(let t=0;t<k;t++){let n=(e+O)*c+t+O,r=(e*k+t)*4;j[r]=w[n]*255+.5|0,j[r+1]=T[n]*255+.5|0,j[r+2]=E[n]*255+.5|0,j[r+3]=m[n]*255+.5|0}for(let e=0;e<r*i;e++)v[e*4+1]=b[e];let ee=Math.max(1,x.length),M=new Uint8Array(ee*2*4);x.forEach(({box:t,shape:r,room:i},a)=>{M.set([t[0],t[1],t[2],t[3]],a*4),M.set([r,Ci(e.function,n.rooms[i].kind,e.theme),i*37&255,255],(ee+a)*4)});let N=null,[P,F]=[r*4,i*4],te=Gi(e,t);if((S||te)&&(N=new Uint8Array(P*F*4)),N&&te)for(let e=0;e<P*F;e++)N[e*4+1]=te[e]*255+.5|0;if(N&&S){let e=new Float32Array(P*F);for(let t=0;t<i;t++)for(let a=0;a<r;a++){let o=t*r+a;if(n.cells[o]<0)continue;let s=(e,t)=>e>=0&&t>=0&&e<r&&t<i&&b[t*r+e]===255;if(b[o]===255||s(a-1,t)||s(a+1,t)||s(a,t-1)||s(a,t+1))for(let n=t*4;n<(t+1)*4;n++)e.fill(1,n*P+a*4,n*P+(a+1)*4)}let t=J(e,P,F,1.68);for(let e=0;e<P*F;e++)N[e*4]=t[e]*255+.5|0}let I=Dn(w,c,l,4,o,r,i,(e,t)=>n.cells[t*r+e]>=0&&!ri(b[t*r+e]));return{w:k,h:A,pad:D,data:j,cells:v,liquidKind:_,shapes:M,shapeCount:x.length,cave:N,caverns:S,mat:!!te,terrain:qi(e,t),dist:I,lift:Ki(e,t)}}var Wi=new Set([`fungus`,`toadstool`,`mushroom`]);function Gi(e,t){let n=e.levels[t],{nx:r,ny:i}=e,a=n.furniture.filter(e=>e.kind===`mycelium`);if(!a.length)return null;let o=new Uint8Array(r*i),s=e=>{for(let t=Math.max(0,e.y);t<Math.min(i,e.y+e.h);t++)for(let n=Math.max(0,e.x);n<Math.min(r,e.x+e.w);n++)o[t*r+n]=1};a.forEach(s);let c=(e,t)=>e>=0&&t>=0&&e<r&&t<i&&o[t*r+e]===1;for(let e of n.furniture){if(!Wi.has(e.kind))continue;let t=!1;for(let n=e.y-1;n<=e.y+e.h&&!t;n++)for(let r=e.x-1;r<=e.x+e.w&&!t;r++)t=c(r,n);t&&s(e)}let l=o.slice();for(let e=0;e<i;e++)for(let t=0;t<r;t++)if(!(n.cells[e*r+t]>=0))for(let i=e-1;i<=e+1&&!l[e*r+t];i++)for(let a=t-1;a<=t+1;a++)c(a,i)&&n.cells[i*r+a]>=0&&(l[e*r+t]=1);let[u,d]=[r*4,i*4],f=new Float32Array(u*d);for(let e=0;e<i;e++)for(let t=0;t<r;t++)if(l[e*r+t])for(let n=e*4;n<(e+1)*4;n++)f.fill(1,n*u+t*4,n*u+(t+1)*4);return J(f,u,d,2).map(e=>Math.min(1,e*1.25))}function Ki(e,t){let n=e.levels[t],{nx:r,ny:i}=e;if(n.paths?.length)return null;let a=Dt(n,r,i);if(!a)return null;let{v:o,h:s}=Mt(a,n),c=new Uint8Array(r*i);for(let e of n.furniture)if(e.kind===`rubble_slope`)for(let t=e.y;t<Math.min(i,e.y+e.h);t++)for(let n=e.x;n<Math.min(r,e.x+e.w);n++)c[t*r+n]=1;let l=e=>a.ramp[e]&&c[e]===1,u=[];for(let e=0;e<i;e++)for(let t=0;t<=r;t++)o[e*(r+1)+t]&&u.push([t,e,1,o[e*(r+1)+t],a.ft[e*r+t-1]]);for(let e=0;e<=i;e++)for(let t=0;t<r;t++)s[e*r+t]&&u.push([t,e,0,s[e*r+t],a.ft[(e-1)*r+t]]);let d=xi.has(e.function),f=d?8:4,[p,m]=[r*f,i*f];if(!u.length&&!a.ramp.some(e=>e))return null;let h=new Float32Array(p*m).fill(1/0),g=new Float32Array(p*m),_=new Float32Array(p*m);for(let[e,t,o,s,c]of u){let[l,u]=[e-gi,t-gi],[v,y]=o?[e+gi,t+1+gi]:[e+1+gi,t+gi];for(let b=Math.max(0,Math.floor(u*f));b<Math.min(m,Math.ceil(y*f));b++)for(let u=Math.max(0,Math.floor(l*f));u<Math.min(p,Math.ceil(v*f));u++){let[l,m]=[(u+.5)/f,(b+.5)/f],[v,y,x]=o?[l-e,m,t]:[m-t,l,e],S=Math.max(0,x-y,y-x-1),C=d?Math.max(Math.abs(v),S):Math.hypot(v,S),w=C+.001*S,T=b*p+u;if(C>=gi||w>=h[T])continue;h[T]=w;let E=Math.min(i-1,Math.floor(m))*r+Math.min(r-1,Math.floor(l)),D=v>0==s>0;n.cells[E]>=0&&!a.ramp[E]&&(a.ft[E]>=Math.max(c,c+s)?D=!0:a.ft[E]<=Math.min(c,c+s)&&(D=!1)),g[T]=D?C:-C,_[T]=Math.abs(s)}}let v=new Int8Array(r*i),y=[];for(let e=0;e<r*i;e++){let t=(Math.floor(e/r)*f+(f>>1))*p+e%r*f+(f>>1);h[t]<1/0&&(v[e]=g[t]>0?1:-1,y.push(e))}for(let e of[!0,!1]){let t=e?y:Array.from(v.keys()).filter(e=>v[e]);for(let o=0;o<t.length;o++){let s=t[o],[c,l]=[s%r,Math.floor(s/r)];for(let o of[c>0?s-1:-1,c+1<r?s+1:-1,l>0?s-r:-1,l+1<i?s+r:-1])o<0||v[o]||(e?n.cells[s]>=0&&n.cells[o]>=0&&a.ft[o]===a.ft[s]:n.cells[o]<0)&&(v[o]=v[s],t.push(o))}}for(let e=0;e<p*m;e++)h[e]===1/0&&(g[e]=(v[Math.floor(Math.floor(e/p)/f)*r+Math.floor(e%p/f)]||-1)*gi);let b=new Float32Array(p*m).fill(1);for(let e=0;e<i;e++)for(let t=0;t<r;t++)if(a.ramp[e*r+t])for(let n=Math.max(0,Math.floor((e-vi)*f));n<Math.min(m,Math.ceil((e+1+vi)*f));n++)for(let r=Math.max(0,Math.floor((t-vi)*f));r<Math.min(p,Math.ceil((t+1+vi)*f));r++){let[i,a]=[(r+.5)/f,(n+.5)/f],o=Math.hypot(Math.max(0,t-i,i-t-1),Math.max(0,e-a,a-e-1)),s=n*p+r;b[s]=Math.min(b[s],Math.min(1,o/vi))}let x=(e,t,o)=>{let s=[];for(let[c,l]of[[-1,0],[1,0],[0,-1],[0,1]]){let[u,d]=[e+c,t+l];if(u<0||d<0||u>=r||d>=i)continue;let f=d*r+u;if(n.cells[f]<0||a.ramp[f]||a.ft[f]===a.ft[o])continue;let[p,m]=[c>0?e+1:e,l>0?t+1:t];s.push([p,m,c?p:p+1,l?m:m+1,a.ft[f]])}return s},S=[];for(let e=0;e<r*i;e++)if(l(e))for(let t of x(e%r,Math.floor(e/r),e))S.push([...t,a.ft[e]]);let C=new Float32Array(p*m).fill(-1),w=new Uint8Array(p*m),T=new Uint8Array(p*m),E=new Uint8Array(r*i),D=new Uint8Array(r*i);for(let e=0;e<r*i;e++){if(!a.ramp[e]||D[e])continue;let t=[e];D[e]=1;let[o,s,c,l]=[0,0,1/0,-1/0];for(let e=0;e<t.length;e++){let u=t[e],[d,f]=[u%r,Math.floor(u/r)];for(let[e,p]of[[-1,0],[1,0],[0,-1],[0,1]]){let[m,h]=[d+e,f+p];if(m<0||h<0||m>=r||h>=i)continue;let g=h*r+m;if(n.cells[g]<0)continue;if(a.ramp[g]){D[g]||(D[g]=1,t.push(g));continue}let _=Math.sign(a.ft[g]-a.ft[u]);[o,s]=[o+_*e,s+_*p],_<0&&(c=Math.min(c,a.ft[g])),_>0&&(l=Math.max(l,a.ft[g]))}}let u=(Math.round(Math.atan2(s,o)/(Math.PI/4))+8)%8,d=c<1/0&&l>-1/0?l-c:c<1/0||l>-1/0?2*Math.abs(a.ft[e]-(c<1/0?c:l)):0,f=Math.min(248,Math.round(d/yi*255/8)*8)+u;for(let e of t)E[e]=f}if(S.length){let e=(e,t,n)=>Math.hypot(e-Math.min(Math.max(e,n[0]),n[2]),t-Math.min(Math.max(t,n[1]),n[3]));for(let t=0;t<i;t++)for(let n=0;n<r;n++){if(!l(t*r+n))continue;let i=S.filter(e=>e[0]>=n-3&&e[2]<=n+4&&e[1]>=t-3&&e[3]<=t+4);for(let a=Math.max(0,t*f-1);a<Math.min(m,(t+1)*f+1);a++)for(let o=Math.max(0,n*f-1);o<Math.min(p,(n+1)*f+1);o++){let[s,c]=[(o+.5)/f,(a+.5)/f],[l,u]=[1/0,1/0];for(let t of i){let n=e(s,c,t);t[4]<t[5]&&(l=Math.min(l,n)),t[4]>t[5]&&(u=Math.min(u,n))}if(l===1/0&&u===1/0)continue;let d=a*p+o,m=o>=n*f&&o<(n+1)*f&&a>=t*f&&a<(t+1)*f;(m||!T[d])&&(m&&(T[d]=1),C[d]=u===1/0?1:l===1/0?0:l/(l+u),m&&(w[d]=E[t*r+n]))}}}let[O,k]=[g,_];if(!d){let e=.36*f;[O,k]=[J(g,p,m,e),J(_,p,m,e)]}let A=new Uint8Array(p*m*4);for(let e=0;e<p*m;e++)A[e*4]=Math.max(1,Math.min(255,Math.round(128+O[e]*_i))),A[e*4+1]=Math.min(255,Math.round(k[e]/yi*255)),A[e*4+2]=Math.round(b[e]*255),C[e]>=0&&(A[e*4+3]=1+Math.round(C[e]*254)),T[e]&&(A[e*4+1]=w[e]);return{data:A,res:f}}function qi(e,t){let n=e.levels[t],{nx:r,ny:i}=e,a=n.furniture.filter(e=>bi[e.kind]!==void 0);if(!a.length)return null;let o=new Uint8Array(r*i*4);for(let e of a){let t=bi[e.kind];for(let n=Math.max(0,e.y);n<Math.min(i,e.y+e.h);n++)for(let i=Math.max(0,e.x);i<Math.min(r,e.x+e.w);i++)o[(n*r+i)*4+t]=1,t===1&&(o[(n*r+i)*4]=1)}let s=o.slice();for(let e=0;e<i;e++)for(let t=0;t<r;t++)if(!(n.cells[e*r+t]>=0)){for(let a=Math.max(0,e-1);a<=Math.min(i-1,e+1);a++)for(let i=Math.max(0,t-1);i<=Math.min(r-1,t+1);i++)if(!(n.cells[a*r+i]<0))for(let n=0;n<4;n++)s[(e*r+t)*4+n]|=o[(a*r+i)*4+n]}let[c,l]=[r*4,i*4],u=new Uint8Array(c*l*4);for(let e=0;e<4;e++){if(!a.some(t=>bi[t.kind]===e||e===0&&t.kind===`water_deep`))continue;let t=new Float32Array(c*l);for(let n=0;n<i;n++)for(let i=0;i<r;i++)if(s[(n*r+i)*4+e])for(let e=n*4;e<(n+1)*4;e++)t.fill(1,e*c+i*4,e*c+(i+1)*4);let n=J(t,c,l,(e===2?.24:.3)*4);for(let t=0;t<c*l;t++)u[t*4+e]=n[t]*255+.5|0}return u}function Ji(e,t){let n=hn(),[r,i]=[Math.floor(e),Math.floor(t)],[a,o]=[e-r,t-i];a=a*a*(3-2*a),o=o*o*(3-2*o);let s=(e,t)=>n[((t&511)*512+(e&511))*4];return((s(r,i)*(1-a)+s(r+1,i)*a)*(1-o)+(s(r,i+1)*(1-a)+s(r+1,i+1)*a)*o)/255}var Yi=(e,t)=>.55*Ji(e,t)+.3*Ji(e*2.13+7.1,t*2.13+7.1)+.15*Ji(e*4.37+3.3,t*4.37+3.3);function Xi(e,t,n,r){let{w:i,h:a,pad:o,data:s}=e,c=(e,t)=>{let n=Math.max(0,Math.min(i-1,(e+o)*4-.5)),r=Math.max(0,Math.min(a-1,(t+o)*4-.5)),[c,l]=[Math.floor(n),Math.floor(r)],[u,d]=[n-c,r-l],[f,p]=[Math.min(i-1,c+1)-c,(Math.min(a-1,l+1)-l)*i],m=(l*i+c)*4;return((s[m]*(1-u)+s[m+f*4]*u)*(1-d)+(s[m+p*4]*(1-u)+s[m+(p+f)*4]*u)*d)/255},l=.25,u=(e,t)=>{let[n,i]=[(c(e+l,t)-c(e-l,t))/(2*l),(c(e,t+l)-c(e,t-l))/(2*l)],a=(c(e,t)-.5)/Math.max(Math.hypot(n,i),.35);return r?a+r*((Yi(e*.8+3,t*.8+3)-.5)*.75+(Ji(e*3.7,t*3.7)-.5)*.25+(Ji(e*9,t*9)-.5)*.08):a},d=new Uint8Array(t*n);for(let r=0;r<t*n;r++)d[r]=e.cells[r*4+1];return Object.assign(u,{shaped:d})}var Zi=24,Qi=.25,$i=.3;function ea(e,t,n){let[r,i]=[e(t-$i,n)-e(t+$i,n),e(t,n-$i)-e(t,n+$i)],a=Math.max(Math.hypot(r,i),1e-9);return[r/a,i/a]}function ta(e,t,n,r,i,a){let o=e(t,n),s=[],c=r;for(let r=0;r<Zi;r++){let[a,l]=[Math.cos(r/Zi*Math.PI*2),Math.sin(r/Zi*Math.PI*2)],u=o;for(let r=Qi;r<=c+Qi/2;r+=Qi){let d=e(t+a*r,n+l*r);if(d>=0!=o>=0){let e=r-Qi+Qi*u/(u-d);s.push({t:e,x:t+a*e,y:n+l*e,ux:a,uy:l}),c=Math.min(c,e+i);break}u=d}}s.sort((e,t)=>e.t-t.t);let l=null,u=2;for(let e of s){if(e.t>s[0].t+i)break;let t=a(e.x,e.y,e.ux,e.uy);if(t<u&&([l,u]=[e,t]),!t)break}if(!l)return null;let{x:d,y:f}=l,[p,m,h]=[d,f,Math.abs(e(d,f))];for(let t=0;t<3&&h<=$i;t++){let t=e(p,m),[n,r]=ea(e,p,m);p+=n*t,m+=r*t;let i=Math.abs(e(p,m));i<h&&([d,f,h]=[p,m,i])}let[g,_]=ea(e,d,f);return{x:d,y:f,dx:g,dy:_}}var na=`#version 300 es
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
`,ra=`#version 300 es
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
`,ia=new Set([`tunnel`,`cobweb`,`shelf_fungus`,`ore_vein`,`niche`,`chains`,`sconce`,`banner`,`pipe`,`ladder`]),aa=new Set([`dais`,`collapsed_wall`,`throne`,`steps`,`climb_ladder`,`arcane_workbench`]),oa=new Set([`throne`]),sa=new Set([`sewage`,`lava`,`rail`,`guano`,`moss`,`mycelium`,`rubble`,`debris`,`sulfur`,`drain`,`grille`]),ca=new Set([`drain`,`grille`]),la=[[0,-1],[1,0],[0,1],[-1,0]],ua=e=>e.back!==void 0&&e.back>=0&&e.back<4?la[e.back]:null,da=([e,t])=>!e&&!t?null:Math.abs(t)>=Math.abs(e)?t<0?0:2:e>0?1:3,fa={chest:`chest`,barrel:`barrel`,crate:`crate`,table:`table`,rug:`rug`,altar:`altar`,statue:`statue`,pillar:`pillar`,cage:`cage`,rack:`rack`,weapon_rack:`weapon_rack`,cot:`cot`,sarcophagus:`sarcophagus`,winch:`winch`,trapdoor:`trapdoor`,bookshelf:`bookcase`,desk:`desk`,long_table:`long_table`,vat:`vat`,anvil:`anvil`,forge:`forge`,hearth:`hearth`,keg_rack:`keg_rack`,chair_of_office:`chair_of_office`};function pa(e,t){return t?fa[e]:P.has(e)||!M.has(e)||oa.has(e)?e:void 0}var ma=new Set([`boulder`,`guano`,`moss`,`rubble`,`debris`,`sulfur`,`ore_vein`,`nest`,`rat_nest`]),ha=[10130827,14172463,15239466,15256618,4173394,3114712,10114772,15789280],ga=e=>{if(e>=0&&e<ha.length)return ha[e];if(e>31)return ha[0];let t=e-ha.length;return _a((t*47+20)%360/360,.62,[.5,.36,.64][t%3])};function _a(e,t,n){let r=t*Math.min(n,1-n),i=t=>{let i=(t+e*12)%12;return Math.round(255*(n-r*Math.max(-1,Math.min(i-3,9-i,1))))};return i(0)<<16|i(8)<<8|i(4)}var va=new Set([`water_shallow`,`water_deep`,`chasm`,`rubble_slope`]),ya=new Set([`rope_bridge`,`stone_bridge`,`stepping_stone`]),Y=(e,t,n)=>{let r=Math.sin(e*127.1+t*311.7+n*74.7)*43758.5453;return r-Math.floor(r)};function ba(e,t){let n=n=>{let r=e>>n&255;return Math.round(t<1?r*t:r+(255-r)*(t-1))&255};return n(16)<<16|n(8)<<8|n(0)}var X=[3422270,7107452,11186875];function xa(e,t,n,r,i){let[a,o,s]=[.36,.27,.105],c=n-.06,l=i?.1:0,u=c-.06-l,d=(n,r)=>{e.moveTo(t+s,c+.02).lineTo(t+s,u).arc(t,u,s,0,Math.PI,!0).lineTo(t-s,i?u+.05:c+.02).stroke({width:n,color:r,cap:`round`})};d(.095,I),d(.055,13225684),e.arc(t,u,s,Math.PI*1.1,Math.PI*1.45).stroke({width:.018,color:16054008,cap:`round`}),e.roundRect(t-a/2,c,a,o,.06).fill(ba(r,.72)),e.roundRect(t-a/2+.02,c+.015,a-.04,o*.62,.05).fill(r),e.moveTo(t-a/2+.06,c+.04).lineTo(t+a/2-.08,c+.04).stroke({width:.022,color:ba(r,1.45),cap:`round`}),e.roundRect(t-a/2,c,a,o,.06).stroke({width:.035,color:I}),e.circle(t,c+.11,.034).fill(I),e.poly([t-.018,c+.12,t+.018,c+.12,t+.03,c+.205,t-.03,c+.205]).fill(I)}function Sa(e,t,n,r){e.circle(t,n,.47).fill({color:r,alpha:.13}).stroke({width:.035,color:r,alpha:.6});let[i,a]=[Math.cos(-.45)*1.3,Math.sin(-.45)*1.3],o=(e,r)=>[t+.02+e*i-r*a,n+e*a+r*i],[s,c]=o(-.2,.2),l=.5,u=(e,t)=>[s+(e*Math.cos(l)-t*Math.sin(l))*1.25,c+(e*Math.sin(l)+t*Math.cos(l))*1.25];e.moveTo(...o(-.2,.06)).lineTo(...u(-.09,0)).stroke({width:.018,color:I});let d=[...u(-.1,0),...u(-.04,-.07),...u(.13,-.07),...u(.13,.07),...u(-.04,.07)];e.poly(d).fill(ba(r,.75)),e.poly([...u(-.07,-.01),...u(-.03,-.055),...u(.11,-.055),...u(.11,.02),...u(-.03,.02)]).fill(r),e.poly(d).stroke({width:.025,color:I,join:`round`}),e.circle(...u(-.035,0),.016).fill(I);let f=(t,n)=>{e.circle(...o(-.2,0),.1365).stroke({width:t,color:n}),e.moveTo(...o(-.1,0)).lineTo(...o(.3,0)).stroke({width:t,color:n,cap:`round`}),e.moveTo(...o(.2,0)).lineTo(...o(.2,.11)).moveTo(...o(.29,0)).lineTo(...o(.29,.13)).stroke({width:t*.95,color:n,cap:`square`})};f(.12,I),f(.068,X[1]),e.arc(...o(-.2,0),.1365,-.45+Math.PI*1.05,-.45+Math.PI*1.6).stroke({width:.024,color:X[2]}),e.moveTo(...o(-.08,-.014)).lineTo(...o(.27,-.014)).stroke({width:.022,color:X[2],cap:`round`})}function Ca(e,t,n,r,i=9){let a=[],o=Y(r,3,7)*Math.PI*2;for(let s=0;s<i;s++){let c=o+s/i*Math.PI*2,l=n*(.84+.3*Y(r,s,11));a.push(e+Math.cos(c)*l,t+Math.sin(c)*l*.9)}return a}var wa=[`no cover`,`half cover`,`three-quarters cover`,`total cover`],Ta=g.from({vertex:en,fragment:na,name:`underground`}),Ea=g.from({vertex:en,fragment:ra,name:`yardpave`}),Da=.62;function Oa(e,t,n){let r=e=>t>=e.x&&t<e.x+e.w&&n>=e.y&&n<e.y+e.h;return e.furniture.find(e=>r(e)&&!ve.has(e.kind))??e.furniture.find(r)}function ka(e,t,n=4){let r=Math.sin(e*127.1+t*311.7)*43758.5453;return Math.floor((r-Math.floor(r))*n)}var Aa=new Set([`wall_banner`,`standing_banner`]);function ja(e,t,n=!1,r=0){return n?e===`boss chamber`?8220772:r>=10?10721414:r>=5?9997692:9076850:e===`boss chamber`?9274745:e===`sewer tunnel`||e===`service passage`?9076076:[`arena floor`].includes(e)?13152644:[`kitchen`,`scullery`,`baths`,`forge`,`brewhouse`].includes(e)?9407104:e===`courtyard`||e===`garth`?Na:e===`inn yard`?9801603:e===`dirt yard`?10126951:e===`ballroom`?12291420:e===`battlements`||e===`wall walk`||e===`roof`?11051670:e===`open to below`?-1:e===`roof terrace`?Pa:e===`stands`?9075300:oi.has(e)?Fa:t<0||`nave.sanctuary.crypt.ossuary.great hall.mess hall.dungeon.guardroom.armory.vault.chapel.oratory.courtroom.counting house.hall.entry hall.foyer.holding pen.beast pen.cell.warehouse floor.screens passage.mural passage.landing.entrance hall.gate passage.keep yard.well room.garrison.throne room.banqueting hall.royal chapel.stair hall.servants' hall.side chapel.shrine.chapter house.cloister walk.refectory.arcade.strongroom.warded vault.trophy hall`.split(`.`).includes(e)?10327948:11041359}var Ma=e=>e===10327948||e===9407104||e===11051670||e===9801603,Na=8362582,Pa=12889480,Fa=11771256;function Ia(e,t,n){if(n===Na||n===Pa||n===Fa)return[];if(!Ma(n))return[1,2,3].map(n=>[[e,t+n/4],[e+1,t+n/4]]);let r=(t%2+2)%2;return[[[e,t+.5],[e+1,t+.5]],[[e+r*.5+.25,t],[e+r*.5+.25,t+.5]],[[e+(1-r)*.5+.25,t+.5],[e+(1-r)*.5+.25,t+1]]]}var La=new Set([`battlements`,`wall walk`,`tower top`,be]),Ra=new Set([`hall`,`corridor`,`landing`,`screens passage`,`mural passage`,`entrance hall`,`cloister walk`,`keep yard`,`nave`,`minstrels' gallery`,`gate passage`,`courtyard`,`long gallery`,`stair hall`]);function za(e){switch(e){case`bed`:case`cot`:return 8215100;case`rug`:return 9124410;case`hearth`:case`oven`:case`forge`:return 4867136;case`barrel`:case`keg_rack`:case`vat`:return 7227948;case`crate`:return 10123854;case`altar`:case`statue`:case`pillar`:case`sarcophagus`:case`bell`:return 12104358;case`cage`:return 5591629;case`trapdoor`:return 6965802;case`bath`:return 8364981;case`telescope`:case`anvil`:return 4146248;default:return 6176808}}var Ba=/keep|castle|tower|gate|temple|shrine|chapel|church|cathedral|abbey|monaster|bank|hall|guard|barrack|fort|lighthouse|prison|jail|citadel|palace|library|mausoleum|treasury|armou?ry|bastion|wall|arena/i,Va=/barn|stable|mill|warehouse|shed|farm|cabin|hut|longhouse|boathouse|granary|yurt|lodge/i;function Ha(e){return Ba.test(e)?5722956:Va.test(e)?5126954:6773837}var Ua=11783121;function Wa(e){let t=e.levels[e.entry_level]??e.levels[0];if(!t)return null;let[n,r,i,a]=[1/0,-1/0,1/0,-1/0];for(let o=0;o<t.cells.length;o++){if(t.cells[o]<0)continue;let[s,c]=[o%e.nx,Math.floor(o/e.nx)];[n,r,i,a]=[Math.min(n,s),Math.max(r,s),Math.min(i,c),Math.max(a,c)]}return n>r?null:{cx:(n+r+1)/2,cy:(i+a+1)/2,r:(r-n+1+(a-i+1))/4}}var Ga=13219738,Ka=16050380,qa=7031340,Ja=2235415,Ya=14273712,Xa=15918792,Za=(e,t)=>{let n=n=>Math.max(0,Math.min(255,Math.round((e>>n&255)*t)));return n(16)<<16|n(8)<<8|n(0)},Z=e=>`${e[0]},${e[1]}`,Qa=(e,t)=>Math.abs(e[0]-t[0])<=1&&Math.abs(e[1]-t[1])<=1;function $a(e){let t=[];for(let n of e?.furniture??[]){if(n.kind!==`winder`)continue;let e=[n.x,n.y],r=t[t.length-1];r&&Qa(r[r.length-1],e)?r.push(e):t.push([e])}return t}function eo(e,t){let n=t=>new Set((e.levels[t]?.furniture??[]).filter(e=>e.kind===`winder`).map(e=>`${e.x},${e.y}`)),[r,i]=[n(t+1),n(t-1)],a=new Set,o=new Set;for(let n of $a(e.levels[t])){let[e,t]=[n[0],n[n.length-1]];n.length>=2&&r.has(Z(t))&&a.add(Z(t)),i.has(Z(e))&&o.add(Z(e))}return{up:a,down:o}}var Q=.92,[to,no]=[N/64,ae/64];function ro(e){let t=new Map;for(let n of e.levels)for(let e of n.furniture)(e.kind===`winder`||e.kind===`stair_well`)&&t.set(`${e.x},${e.y}`,[e.x,e.y]);let n=new Map,r=Wa(e),i=new Set;for(let[e,a]of t){if(i.has(e))continue;let o=[],s=[a];for(i.add(e);s.length;){let e=s.pop();o.push(e);for(let n=-1;n<=1;n++)for(let r=-1;r<=1;r++){let a=`${e[0]+r},${e[1]+n}`,o=t.get(a);o&&!i.has(a)&&(i.add(a),s.push(o))}}let c=o.map(e=>[e[0]+.5,e[1]+.5]),l=null;if(r&&c.every(([e,t])=>Math.hypot(e-r.cx,t-r.cy)>=r.r-1-1e-6&&Math.hypot(e-r.cx,t-r.cy)<=r.r+.75)?l=r:c.length>=3&&(l=io(c)),l??=r,l)for(let e of o)n.set(Z(e),l)}return n}function io(e){let[t,n]=[e.reduce((e,t)=>e+t[0],0)/e.length,e.reduce((e,t)=>e+t[1],0)/e.length],[r,i,a,o,s,c,l]=[0,0,0,0,0,0,0];for(let[u,d]of e){let[e,f]=[u-t,d-n];[r,i,a]=[r+e*e,i+f*f,a+e*f],[o,s,c,l]=[o+e*e*e,s+f*f*f,c+e*f*f,l+f*e*e]}let u=r*i-a*a;if(Math.abs(u)<1e-9)return null;let[d,f]=[.5*(o+c),.5*(s+l)],[p,m]=[Math.round(((d*i-f*a)/u+t)*2)/2,Math.round(((f*r-d*a)/u+n)*2)/2],h=Math.max(...e.map(e=>Math.hypot(e[0]-p,e[1]-m)));return{cx:p,cy:m,r:Math.ceil(h*2-1e-6)/2}}function ao(e,t,n,r){let i=[];for(let[n,r]of e){let e=Math.atan2(r+.5-t.cy,n+.5-t.cx),a=i[i.length-1];i.push(a===void 0?e:a+Math.atan2(Math.sin(e-a),Math.cos(e-a)))}let a=oo(t),o=e.length,[s,c]=[i[0]-a,i[o-1]+a];if(o<2)return{th:i,lo:s,hi:c,cuts:[]};let[l,u]=[n?i[0]+a:s,r?i[o-1]-a:c];if(u-l<.001)return{th:i,lo:s,hi:c,cuts:[]};let d=Math.max(2,Math.round((u-l)/(Math.PI/2)*11));return{th:i,lo:s,hi:c,cuts:Array.from({length:d+1},(e,t)=>l+(u-l)*t/d)}}var oo=e=>.5/Math.max(1,e.r-Q/2),$=(e,t,n)=>[e.cx+t*Math.cos(n),e.cy+t*Math.sin(n)];function so(e,t,n,r,i){let a=Math.max(2,Math.ceil(Math.abs(i-r)/.05)),o=[];for(let t=0;t<=a;t++)o.push(...$(e,n,r+(i-r)*t/a));for(let n=a;n>=0;n--)o.push(...$(e,t,r+(i-r)*n/a));return o}function co(e,t,n,r,i){let a=Math.max(2,Math.ceil(Math.abs(i-r)/.05)),o=$(t,n,r);e.moveTo(o[0],o[1]);for(let o=1;o<=a;o++){let s=$(t,n,r+(i-r)*o/a);e.lineTo(s[0],s[1])}}function lo(e,t,n,r,i){let a=Math.sign(i-r)||1,o=.24/n,s=$(t,n,i),[c,l]=[-Math.sin(i)*a,Math.cos(i)*a],[u,d]=[s[0]-c*.26,s[1]-l*.26],f=[s[0],s[1],u-l*.17,d+c*.17,u+l*.17,d-c*.17];co(e,t,n,r,i-a*o),e.stroke({width:.15,color:I,cap:`round`,join:`round`}),e.poly(f).stroke({width:.07,color:I,join:`round`}),co(e,t,n,r,i-a*o),e.stroke({width:.075,color:Xa,cap:`round`,join:`round`}),e.poly(f).fill(Xa)}function uo(e,t,n,r,i,a=-1/0,o=1/0){let[s,c]=[t.r-Q,t.r],l=n.cuts.length-1,u=t.r-Q/2;for(let i=0;i<l;i++){let[u,d]=[Math.max(a,n.cuts[i]),Math.min(o,n.cuts[i+1])];d-u<=1e-6||e.poly(so(t,s,c,u,d)).fill(Za(Ga,r((i+.5)/l)))}for(let r=1;r<l;r++){let i=n.cuts[r];if(i<=a||i>=o)continue;let[l,u]=[$(t,s,i),$(t,c,i)];e.moveTo(l[0],l[1]).lineTo(u[0],u[1])}e.stroke({width:no,color:I,alpha:i});for(let r=1;r<l;r++){let i=n.cuts[r]+.045/u;if(i<=a||i>=o)continue;let[l,d]=[$(t,s+.03,i),$(t,c,i)];e.moveTo(l[0],l[1]).lineTo(d[0],d[1])}e.stroke({width:.016,color:Ka,alpha:.55*i})}function fo(e,t,n,r){if(r-n<=.001)return;let i=t.r-Q+.045;co(e,t,i,n,r),e.stroke({width:.11,color:I,cap:`round`,join:`round`}),co(e,t,i,n,r),e.stroke({width:.055,color:qa,cap:`round`,join:`round`});for(let a of[n,r]){let n=$(t,i,a);e.circle(n[0],n[1],.065).fill(qa).stroke({width:no,color:I})}}function po(e,t,n){let r=t.levels[n];if(!r)return;let i=r.furniture.filter(e=>e.kind===`stair_well`).map(e=>[e.x,e.y]),a=$a(r);if(!a.length&&!i.length)return;let o=ro(t),{up:s,down:c}=eo(t,n);if(i.length){let r=new Set(i.map(Z)),a=eo(t,n-1);for(let i of $a(t.levels[n-1])){let t=i.map((e,t)=>r.has(Z(e))?t:-1).filter(e=>e>=0),n=o.get(Z(i[0]));if(!t.length||!n)continue;for(let e of t)r.delete(Z(i[e]));let s=i.length,c=s>=2&&a.up.has(Z(i[s-1])),l=ao(i,n,a.down.has(Z(i[0])),c),u=oo(n),d=Math.min(...t.map(e=>l.th[e]))-u,f=c&&l.cuts.length?l.cuts[l.cuts.length-1]:Math.max(...t.map(e=>l.th[e]))+u;e.poly(so(n,n.r-Q,n.r,d,f)).fill(Ja),uo(e,n,l,e=>.22+.4*e,.55,d,f),e.poly(so(n,n.r-Q,n.r,d,f)).fill({color:Ja,alpha:.3}).stroke({width:to,color:I,join:`round`}),fo(e,n,d,f);let[p,m]=[$(n,n.r-Q+.045,d),$(n,n.r,d)];e.moveTo(p[0],p[1]).lineTo(m[0],m[1]).stroke({width:.11,color:I,cap:`round`}),e.moveTo(p[0],p[1]).lineTo(m[0],m[1]).stroke({width:.055,color:qa,cap:`round`})}for(let t of r){let[n,r]=t.split(`,`).map(Number);e.rect(n,r,1,1).fill(Ja).stroke({width:to,color:I,alpha:.7})}}for(let t of a){let n=o.get(Z(t[0]));if(!n)continue;let r=t.length,i=c.has(Z(t[0])),a=r>=2&&s.has(Z(t[r-1])),l=ao(t,n,i,a),u=oo(n),d=n.r-Q/2,f=[];(i||r<2)&&f.push([l.th[0]-u,l.th[0]+u]),a&&f.push([l.th[r-1]-u,l.th[r-1]+u]);for(let[t,r]of f)e.poly(so(n,n.r-Q,n.r,t,r)).fill(Ya).stroke({width:no,color:I,alpha:.7,join:`round`});if(l.cuts.length){let[t,r]=[l.cuts[0],l.cuts[l.cuts.length-1]];uo(e,n,l,e=>.46+.6*e,.9),e.poly(so(n,n.r-Q,n.r,t,r)).stroke({width:to,color:I,join:`round`}),fo(e,n,i?t:t+Math.min(.5/d,(r-t)*.25),r);let a=Math.min((r-t)*.6,2.4/d),o=(t+r)/2;lo(e,n,d+.04,o-a/2,o+a/2)}i&&lo(e,n,d,l.th[0]+u*.7,l.th[0]-u*.7)}}var mo=`lamp room`,ho=13625066,go=16773828,_o=3420203,vo=13146684,yo=16766554;function bo(e,t){let n=t.rooms.findIndex(e=>e.kind===mo);if(n<0)return null;let[r,i,a,o]=[1/0,-1/0,1/0,-1/0];for(let s=0;s<t.cells.length;s++){if(t.cells[s]!==n)continue;let[c,l]=[s%e.nx,Math.floor(s/e.nx)];[r,i,a,o]=[Math.min(r,c),Math.max(i,c),Math.min(a,l),Math.max(o,l)]}return r>i?null:{ri:n,cx:(r+i+1)/2,cy:(a+o+1)/2,r:Math.min(i-r+1,o-a+1)/2}}function xo(e,t){let n=e.outlines?.length===1?e.outlines[0]:null;if(n&&n.length>=8){let e=n.reduce((e,t)=>e+t[0],0)/n.length,t=n.reduce((e,t)=>e+t[1],0)/n.length;return{cx:e,cy:t,r:n.reduce((n,r)=>n+Math.hypot(r[0]-e,r[1]-t),0)/n.length}}let[r,i,a,o]=[1/0,-1/0,1/0,-1/0];for(let n=0;n<t.cells.length;n++){if(t.cells[n]<0)continue;let[s,c]=[n%e.nx,Math.floor(n/e.nx)];[r,i,a,o]=[Math.min(r,s),Math.max(i,s),Math.min(a,c),Math.max(o,c)]}return r>i?null:{cx:(r+i+1)/2,cy:(a+o+1)/2,r:(i-r+1+(o-a+1))/4}}var So=e=>!!e?.rooms.some(e=>e.kind===mo);function Co(e,t,n){let r=t.levels[n],i=r&&bo(t,r);if(!i)return;let{cx:a,cy:o,r:s}=i,c=(xo(t,r)?.r??s+2)-.3;for(let t=0;t<8;t++){let n=t/8*Math.PI*2+Math.PI/8,r=.16;e.poly([a+Math.cos(n-r)*.4,o+Math.sin(n-r)*.4,a+Math.cos(n-r*.55)*c,o+Math.sin(n-r*.55)*c,a+Math.cos(n+r*.55)*c,o+Math.sin(n+r*.55)*c,a+Math.cos(n+r)*.4,o+Math.sin(n+r)*.4]).fill({color:yo,alpha:.22})}for(let t=0;t<4;t++)e.circle(a,o,s*(.95-t*.18)).fill({color:yo,alpha:.14})}function wo(e,t,n,r){let i=t.levels[n],a=i&&bo(t,i);if(!a)return;let{ri:o,cx:s,cy:c,r:l}=a,u=xo(t,i);if(u){let t=u.r;e.circle(u.cx,u.cy,t).stroke({width:.3,color:9275259}),e.circle(u.cx,u.cy,t-.13).stroke({width:.04,color:I,alpha:.6}),e.circle(u.cx,u.cy,t).stroke({width:.1,color:I}),e.circle(u.cx,u.cy,t).stroke({width:.05,color:6051408});let n=Math.max(12,Math.round(Math.PI*2*t/.8));for(let r=0;r<n;r++){let i=r/n*Math.PI*2;e.circle(u.cx+Math.cos(i)*t,u.cy+Math.sin(i)*t,.065).fill(_o).stroke({width:.025,color:I})}}let d=[];for(let e of r??[]){if(e.rooms[0]!==o&&e.rooms[1]!==o)continue;let[t,n]=[Math.atan2(e.a[1]-c,e.a[0]-s),Math.atan2(e.b[1]-c,e.b[0]-s)],[r,i]=t<n?[t,n]:[n,t];i-r>Math.PI&&([r,i]=[i,r+Math.PI*2]),d.push([r-.04,i+.04])}let f=e=>d.some(([t,n])=>[e,e+Math.PI*2,e-Math.PI*2].some(e=>e>=t&&e<=n)),[p,m]=[l-.13,l+.13];for(let t=0;t<12;t++){let n=t/12*Math.PI*2,r=(t+1)/12*Math.PI*2,i=Array.from({length:7},(e,t)=>n+(r-n)*t/6).filter(e=>!f(e));if(i.length<2)continue;let a=[];for(let e of i)a.push(s+Math.cos(e)*(m+.05),c+Math.sin(e)*(m+.05));for(let e of[...i].reverse())a.push(s+Math.cos(e)*(p-.05),c+Math.sin(e)*(p-.05));e.poly(a).fill(vo).stroke({width:.04,color:I});let o=[];for(let e of i)o.push(s+Math.cos(e)*m,c+Math.sin(e)*m);for(let e of[...i].reverse())o.push(s+Math.cos(e)*p,c+Math.sin(e)*p);e.poly(o).fill(ho);let l=[];for(let e of i)l.push(s+Math.cos(e)*(p+.11),c+Math.sin(e)*(p+.11));for(let e of[...i].reverse())l.push(s+Math.cos(e)*p,c+Math.sin(e)*p);e.poly(l).fill({color:go,alpha:.8});let u=i[Math.floor(i.length/2)];e.moveTo(s+Math.cos(u-.1)*(m-.05),c+Math.sin(u-.1)*(m-.05)).lineTo(s+Math.cos(u+.05)*(m-.05),c+Math.sin(u+.05)*(m-.05)).stroke({width:.03,color:16777215,alpha:.85})}for(let t=0;t<12;t++){let n=t/12*Math.PI*2;f(n)||e.moveTo(s+Math.cos(n)*(p-.06),c+Math.sin(n)*(p-.06)).lineTo(s+Math.cos(n)*(m+.06),c+Math.sin(n)*(m+.06))}e.stroke({width:.05,color:_o,cap:`round`})}function To(e,t){let n=new Map;return e.rooms.forEach((e,r)=>{let i=t?.polys[r];e.kind===`open to below`&&e.shape===1&&i?.length&&n.set(r,i)}),n}function Eo(e,t,n,r,i){let a=5660779,o=(e,t)=>{let n=n=>Math.max(0,Math.min(255,Math.round((e>>n&255)*t)));return n(16)<<16|n(8)<<8|n(0)},s=To(t,i),c=s.size?Or(t,n,r):[];t.rooms.forEach((l,u)=>{if(l.kind!==`roof`)return;let[d,f,p,m,h]=[1/0,1/0,-1/0,-1/0,0];for(let e=0;e<n*r;e++){if(t.cells[e]!==u)continue;let[r,i]=[e%n,Math.floor(e/n)];[d,f,p,m,h]=[Math.min(d,r),Math.min(f,i),Math.max(p,r+1),Math.max(m,i+1),h+1]}if(!h)return;let g=[...s.keys()].find(e=>{let t=c[e];return!!t&&t[0]>d&&t[2]<p&&t[1]>f&&t[3]<m});if(g!==void 0&&i){let t=c[g],[n,r]=[(t[0]+t[2])/2,(t[1]+t[3])/2],s=Math.min(t[2]-t[0],t[3]-t[1])/2,l=i.real?Math.min(...i.parts.map(e=>K([n,r],e)))-q-.85:Math.min(p-n,n-d,m-r,r-f)-.15;if(l>s+.4){let t=(e,t)=>[n+e*Math.cos(t),r+e*Math.sin(t)];for(let n=0;n<64;n++){let[r,i]=[n/64*2*Math.PI,(n+1)/64*2*Math.PI];e.poly([...t(l,r),...t(l,i+.002),...t(s,i+.002),...t(s,r)]).fill(o(a,.975+.175*Math.sin((r+i)/2)))}for(let t=s+.45;t<l-.1;t+=.45)e.circle(n,r,t);e.stroke({width:.03,color:3093819,alpha:.35});for(let n=0;n<16;n++){let r=n/16*2*Math.PI;e.moveTo(...t(s,r)).lineTo(...t(l,r))}e.stroke({width:.04,color:9080985,alpha:.6}),e.circle(n,r,l).stroke({width:.06,color:I}),e.circle(n,r,s).stroke({width:.08,color:I});return}}if(h!==(p-d)*(m-f)){for(let i=0;i<n*r;i++)t.cells[i]===u&&e.rect(i%n,Math.floor(i/n),1,1);e.fill(a);return}let _=p-d>=m-f,v=(_?m-f:p-d)/2,[y,b]=_?[[d+v,(f+m)/2],[p-v,(f+m)/2]]:[[(d+p)/2,f+v],[(d+p)/2,m-v]],x=_?[[[d,f,p,f,...b,...y],1.15],[[d,m,p,m,...b,...y],.8],[[d,f,...y,d,m],1],[[p,f,...b,p,m],.9]]:[[[d,f,d,m,...b,...y],1.15],[[p,f,p,m,...b,...y],.8],[[d,f,...y,p,f],1],[[d,m,...b,p,m],.9]];for(let[t,n]of x)e.poly(t).fill(o(a,n));for(let t=.45;t<v-.1;t+=.45)e.rect(d+t,f+t,p-d-2*t,m-f-2*t);e.stroke({width:.03,color:3093819,alpha:.35}),e.moveTo(d,f).lineTo(...y).lineTo(d+(_?0:p-d),f+(_?m-f:0)),e.moveTo(p,m).lineTo(...b).lineTo(p-(_?0:p-d),m-(_?m-f:0)),e.stroke({width:.05,color:9080985,alpha:.8}),e.moveTo(...y).lineTo(...b).stroke({width:.09,color:10133672}),e.rect(d,f,p-d,m-f).stroke({width:.06,color:I})})}var Do=new WeakMap;function Oo(e,t,n,r,i){let a=To(t,i),o=e=>{let[i,a]=[Math.floor(e[0]),Math.floor(e[1])];return i>=0&&a>=0&&i<n&&a<r?t.cells[a*n+i]:-1},s=e=>{let t=[(e.a[0]+e.b[0])/2,(e.a[1]+e.b[1])/2],n=e.a[0]===e.b[0]?[.5,0]:[0,.5];return a.has(o([t[0]-n[0],t[1]-n[1]]))||a.has(o([t[0]+n[0],t[1]+n[1]]))},c=e=>{let n=[(e.a[0]+e.b[0])/2,(e.a[1]+e.b[1])/2],r=e.a[0]===e.b[0]?[.5,0]:[0,.5];return[o([n[0]-r[0],n[1]-r[1]]),o([n[0]+r[0],n[1]+r[1]])].some(e=>e>=0&&t.rooms[e].kind===`garth`)},l=t.walls.filter(e=>e.rail&&!s(e)),u=l.filter(e=>!c(e)).map(e=>[e.a,e.b]),d=l.filter(c).map(e=>[e.a,e.b]);for(let[e,n]of a){let r=nr(n);u.push(...rr(r,n=>{let i=r[n],a=o([(i.a[0]+i.b[0])/2+i.out[0]*.35,(i.a[1]+i.b[1])/2+i.out[1]*.35]);return a>=0&&a!==e&&Ra.has(t.rooms[a].kind)}))}let f=t=>{for(let n of t){e.moveTo(n[0][0],n[0][1]);for(let t of n.slice(1))e.lineTo(t[0],t[1])}},p=(t,n,r)=>{for(let i of t){let t=r,a=0;for(let r=0;r+1<i.length;r++){let[o,s]=[i[r],i[r+1]],c=Math.hypot(s[0]-o[0],s[1]-o[1]);for(;t<=a+c+1e-6;t+=1){let r=c>0?(t-a)/c:0;e.circle(o[0]+(s[0]-o[0])*r,o[1]+(s[1]-o[1])*r,n)}a+=c}}};d.length&&(f(d),e.stroke({width:.2,color:4867392,cap:`butt`,join:`round`}),f(d),e.stroke({width:.12,color:11840926,cap:`butt`,join:`round`}),p(d,.1,.5),e.fill(7235420),p(d,.055,.5),e.fill(14209212)),u.length&&(f(u),e.stroke({width:.16,color:4008471,cap:`round`,join:`round`}),f(u),e.stroke({width:.07,color:10779210,cap:`round`,join:`round`}),p(u,.09,0),e.fill(4008471))}function ko(e,t,n,r,i){let a=t.walls.filter(e=>e.arcade);if(!a.length)return;let o=(e,i)=>{let[a,o]=[Math.floor(e),Math.floor(i)];return a>=0&&o>=0&&a<n&&o<r?t.cells[o*n+a]:-1},s=[];for(let t of a){let n=Math.hypot(t.b[0]-t.a[0],t.b[1]-t.a[1]);if(n<1e-6)continue;let[r,a]=[(t.b[0]-t.a[0])/n,(t.b[1]-t.a[1])/n],c=[(t.a[0]+t.b[0])/2,(t.a[1]+t.b[1])/2],[l,u]=[-a,r];o(c[0]+l*.5,c[1]+u*.5)>=0&&([l,u]=[-l,-u]);let d=i?q:0,[f,p,m,h]=[t.a[0]+l*d,t.a[1]+u*d,t.b[0]+l*d,t.b[1]+u*d];e.moveTo(f,p).lineTo(m,h).stroke({width:.05,color:4867392,alpha:.45});let g=Math.max(1,Math.round(n/Ao));for(let e=0;e<=g;e++)s.push([f+(m-f)*e/g,p+(h-p)*e/g])}let c=.2;for(let[t,n]of s)e.rect(t-c,n-c,2*c,2*c);e.fill(9406330).stroke({width:.06,color:I});for(let[t,n]of s)e.rect(t-c*.55,n-c*.55,1.1*c,1.1*c);e.fill(13222318)}var Ao=2,jo=new Set([`inn yard`,`dirt yard`]);function Mo(e,t,n,r){let i=(e,i)=>{let[a,o]=[Math.floor(e),Math.floor(i)],s=a>=0&&o>=0&&a<n&&o<r?t.cells[o*n+a]:-1;return s>=0?s:-1},a=(e,n)=>{let r=i(e,n);return r>=0&&jo.has(t.rooms[r].kind)},o=[];for(let e of t.doors){if(e.kind!==`arch`)continue;let t=o[o.length-1],n=t&&(t.b[0]-t.a[0])*(e.b[1]-e.a[1])===(t.b[1]-t.a[1])*(e.b[0]-e.a[0]);n&&t.b[0]===e.a[0]&&t.b[1]===e.a[1]?t.b=[e.b[0],e.b[1]]:n&&t.a[0]===e.b[0]&&t.a[1]===e.b[1]?t.a=[e.a[0],e.a[1]]:o.push({a:[e.a[0],e.a[1]],b:[e.b[0],e.b[1]]})}for(let n of o){let r=Math.hypot(n.b[0]-n.a[0],n.b[1]-n.a[1]);if(r<1.5||r>3.5)continue;let[o,s]=[(n.b[0]-n.a[0])/r,(n.b[1]-n.a[1])/r],[c,l]=[-s,o],u=[(n.a[0]+n.b[0])/2,(n.a[1]+n.b[1])/2];if(a(u[0]+c*.5,u[1]+l*.5)||([c,l]=[-c,-l]),!a(u[0]+c*.5,u[1]+l*.5))continue;let d=(e,t)=>[n.a[0]+o*e+c*t,n.a[1]+s*e+l*t],f=0;for(;f<12;){let e=f+.5,n=[.5,r-.5].every(t=>a(...d(t,e))),o=[-.5,r+.5].every(n=>{let r=i(...d(n,e));return r>=0&&!jo.has(t.rooms[r].kind)});if(!n||!o)break;f++}if(f<1)continue;let p=(t,n,r,i)=>{let a=[d(t,r),d(n,r),d(n,i),d(t,i)];e.poly(a.flat())};p(0,r,0,f),e.fill({color:2826777,alpha:.1}),p(0,r,.35,f-.35),e.fill({color:2826777,alpha:.07});for(let[t,n]of[[-.4,0],[f,f+.4]])p(0,r,t,n),e.fill({color:2826777,alpha:.05});for(let t of[r/2-.5,r/2+.5])p(t-.065,t+.065,-.9,f+.9),e.fill({color:3878948,alpha:.16});let m=Math.max(3,Math.round(r/.48));for(let t of[0,f])for(let n=0;n<m;n++)p(r*n/m+.02,r*(n+1)/m-.02,t-.3,t+.3),e.fill([10327171,9208948,10853771][(n*7+ +!!t)%3]).stroke({width:.025,color:I,alpha:.45});for(let[t,n]of[[.04,.2],[r-.2,r-.04]])p(t,n,.4,.4+r/2),e.fill(7228205).stroke({width:.03,color:I}),p(t+.04,n-.04,.48,.32+r/2),e.fill(9069632);for(let t of[0,f])for(let n of[-.28,r+.28]){let[r,i]=d(n,t),a=.3;e.rect(r-a+.06,i-a+.06,2*a,2*a).fill({color:2826777,alpha:.22}),e.rect(r-a,i-a,2*a,2*a).fill(9735035).stroke({width:.05,color:I}),e.rect(r-a*.6,i-a*.6,1.2*a,1.2*a).fill(12892836)}}}var No=9325624,Po={"felt sanctuary":4610426,"felt hall":6251320},Fo=12095560,Io=9984580,Lo=10518618,Ro=.36;function zo(e,t,n,r,i=40){let a=[];for(let o=0;o<i;o++){let s=o/i*Math.PI*2,c=n*(1+.012*(Y(r,o%(i-1),5)-.5));a.push(e+Math.cos(s)*c,t+Math.sin(s)*c)}return a}function Bo(e,t,n,r,i){let[a,o]=[-n[1],n[0]],[s,c]=[r/2,i/2];return[e-n[0]*s-a*c,t-n[1]*s-o*c,e+n[0]*s-a*c,t+n[1]*s-o*c,e+n[0]*s+a*c,t+n[1]*s+o*c,e-n[0]*s+a*c,t-n[1]*s+o*c]}function Vo(e,t,n,r=No){let[i,a]=t.c,o=Math.round(i*97+a*31),s=t.south;if(n){let[e,t]=[(n.a[0]+n.b[0])/2-i,(n.a[1]+n.b[1])/2-a],r=Math.hypot(e,t);r>.1&&(s=[e/r,t/r])}let c=[-s[1],s[0]],l=Math.max(.9,t.r-.6),u=.5,d=t.r-.75,f=Bo(i-s[0]*d,a-s[1]*d,c,Math.min(1.5,t.r),.7);e.poly(f).fill(6965812).stroke({width:Ho,color:I,join:`round`}),e.poly(Bo(i-s[0]*d,a-s[1]*d,c,Math.min(1.5,t.r)-.16,.54)).stroke({width:.02,color:Fo}),e.poly(zo(i,a,l,o)).fill(Fo).stroke({width:Ho,color:I,join:`round`}),e.poly(zo(i,a,l-.09,o+1)).fill(r),e.poly(zo(i,a,l-.16,o+2)).stroke({width:.018,color:5911588});let p=(l-.16+u)/2,m=Math.max(6,Math.round(Math.PI*2*p/.42));for(let t=0;t<m;t++){let n=t/m*Math.PI*2,[r,o]=[i+Math.cos(n)*p,a+Math.sin(n)*p],[s,c]=[Math.cos(n),Math.sin(n)],[l,u]=[.11,.07];e.poly([r-s*l,o-c*l,r-c*u,o+s*u,r+s*l,o+c*l,r+c*u,o-s*u]).fill(Fo),e.circle(r,o,.022).fill(5911588)}e.poly(zo(i,a,u,o+3,24)).fill(9402974).stroke({width:Ho,color:I,join:`round`});let h=t.r-.3,g=l-.25,_=h-g;if(_>.2){let t=(h+g)/2;e.poly(Bo(i+s[0]*t,a+s[1]*t,s,_,.72)).fill(5664874).stroke({width:Ho,color:I,join:`round`}),e.poly(Bo(i+s[0]*t,a+s[1]*t,s,_-.14,.56)).stroke({width:.02,color:Fo})}}var Ho=.025;function Uo(e,t,n){let[[r,i],a]=[t.c,t.r],o=Math.PI*2,s=n.map(e=>{let t=e.outer??[(e.a[0]+e.b[0])/2,(e.a[1]+e.b[1])/2];return{at:Math.atan2(t[1]-i,t[0]-r),half:Math.asin(Math.min(.95,Math.min(Math.hypot(e.b[0]-e.a[0],e.b[1]-e.a[1]),.95))/2/a)}}),c=[];if(!s.length)c.push([0,o]);else{let e=s.map(e=>[e.at-e.half,e.at+e.half]).sort((e,t)=>e[0]-t[0]);for(let t=0;t<e.length;t++){let n=t+1<e.length?e[t+1][0]:e[0][0]+o;n-e[t][1]>.05&&c.push([e[t][1],n])}}let l=(e,t)=>[r+Math.cos(e)*t,i+Math.sin(e)*t],u=Ro/2-.05,d=.1;for(let[t,n]of c){let r=n-t>=o-1e-9,i=Math.max(2,Math.ceil((n-t)*a/.2)),s=Array.from({length:i+1},(e,r)=>t+(n-t)*r/i),c=e=>s.flatMap(t=>l(t,e)),f=(e,t)=>r?null:[...c(t),...s.slice().reverse().flatMap(t=>l(t,e))];for(let[t,n,r]of[[a-Ro/2,a+Ro/2,I],[a-u,a+u,Lo]]){let i=f(t,n);i?e.poly(i).fill(r):e.poly(c(n)).fill(r).poly(c(t)).cut()}for(let t=0;t<i;t++){let[n,r,i,o]=[l(s[t],a-d),l(s[t],a+d),l(s[t+1],a-d),l(s[t+1],a+d)];e.moveTo(n[0],n[1]).lineTo(o[0],o[1]),e.moveTo(r[0],r[1]).lineTo(i[0],i[1])}e.stroke({width:.022,color:6176808,cap:`round`})}}function Wo(e,t,n,r){let i=r.c,a=Math.hypot(t.b[0]-t.a[0],t.b[1]-t.a[1])||1,o=[(t.b[0]-t.a[0])/a,(t.b[1]-t.a[1])/a],[s,c]=[(t.a[0]+t.b[0])/2-i[0],(t.a[1]+t.b[1])/2-i[1]],l=r.r/(Math.hypot(s,c)||1),[u,d]=[i[0]+s*l,i[1]+c*l],f=Math.min(a,.95),[p,m,h,g]=[u-o[0]*f/2,d-o[1]*f/2,u+o[0]*f/2,d+o[1]*f/2],_=(i[0]-u)*-o[1]+(i[1]-d)*o[0]>=0?1:-1,v=[-o[1]*_,o[0]*_];for(let[t,n]of[[p,m],[h,g]])e.poly(Bo(t,n,o,.12,.39999999999999997)).fill(7227948).stroke({width:Ho,color:I,join:`round`});let y=(f-.12)/2,b=(t,n,r,i)=>{e.poly(Bo(t,n,r,i,.16)).fill(Io).stroke({width:Ho,color:I,join:`round`}),e.poly(Bo(t,n,r,i-.08,.08)).stroke({width:.016,color:Fo});let[a,o]=[.06,.04];e.poly([t-r[0]*a,n-r[1]*a,t-r[1]*o,n+r[0]*o,t+r[0]*a,n+r[1]*a,t+r[1]*o,n-r[0]*o]).fill(Fo)};if(!n){for(let e of[-1,1])b(u+o[0]*e*y*.5,d+o[1]*e*y*.5,o,y);return}for(let[e,t]of[[p+o[0]*.06,m+o[1]*.06],[h-o[0]*.06,g-o[1]*.06]])b(e+v[0]*y*.5,t+v[1]*y*.5,v,y)}var Go=1.75,Ko=1,qo=.85,Jo=1,Yo=new WeakMap,Xo=null,Zo=()=>Xo??=new b({attributes:{aPosition:{buffer:new Float32Array([0,0,1,0,1,1,0,1]),format:`float32x2`},aUV:{buffer:new Float32Array([0,0,1,0,1,1,0,1]),format:`float32x2`}},indexBuffer:new Uint32Array([0,1,2,0,2,3])});function Qo(e){let t=new gs({id:`u:warmup`,settlement:0,building:0,name:null,function:`dungeon`,origin:[0,0],axis:[1,0],across:[0,1],nx:2,ny:2,levels:[{z:-1,name:``,elevation_ft:0,cells:[0,0,-1,0],rooms:[{kind:`chamber`,squares:3,raise_ft:0,center:[1,1]}],walls:[],doors:[],windows:[],furniture:[],roof:!1,has_stairs:!1,natural:!1}],entry_level:0,stairs:[0,0,0,0]},0),n=ue.create({width:4,height:4});e.render({container:t.container,target:n}),n.destroy(!0),t.destroy()}var $o=e=>e.charAt(0).toUpperCase()+e.slice(1),es=(e,t)=>{let n=t?/^(.*\b(?:up|down)) to the .+$/.exec(e):null;return n?`${$o(n[1])} to ${t}`:$o(e)+(t?` · ${t}`:``)},ts=e=>(Math.round(e)%24576+24576)%24576,ns=4867639,rs=!0;function is(e){rs=e}var as=2.4,os=1.7,ss=1.35,cs=11568724,ls=10,us={treasure:11041308,"read-aloud":3104660,trap:10566182,secret:6176646,monster:4612394};function ds(e){let t=e&&us[e]||7031340,n=new L().circle(0,0,11.5).fill({color:2760468,alpha:.55}).circle(0,0,ls).fill(16182480).stroke({width:2,color:t}),r={width:1.4,color:t,cap:`round`,join:`round`};switch(e){case`treasure`:n.roundRect(-5,-1.5,10,6,1).fill(15255146).stroke(r),n.moveTo(-5,-1.5).quadraticCurveTo(0,-6.5,5,-1.5).stroke(r),n.moveTo(-5,1).lineTo(5,1).stroke(r),n.rect(-1,.2,2,2.4).fill(t);break;case`read-aloud`:n.ellipse(0,-1.2,5.6,4).stroke(r),n.moveTo(-2.6,2.3).lineTo(-3.8,5.4).lineTo(0,2.7).stroke(r),n.moveTo(-2.8,-2.2).lineTo(2.8,-2.2).moveTo(-2.8,-.2).lineTo(1.6,-.2).stroke({...r,width:1.1});break;case`trap`:n.moveTo(-5.5,3.6).lineTo(5.5,3.6).stroke(r),n.moveTo(-5,3.6).lineTo(-3.7,-1.8).lineTo(-2.2,1.6).lineTo(-.8,-3.6).lineTo(.8,1.6).lineTo(2.2,-1.8).lineTo(3.7,1.6).lineTo(5,3.6).stroke(r);break;case`secret`:n.circle(0,-1.8,2.4).fill(t),n.poly([-1.3,-.6,1.3,-.6,2.2,4.6,-2.2,4.6]).fill(t);break;case`monster`:n.moveTo(-4.4,1.2).quadraticCurveTo(-5.4,-5.6,0,-5.8).quadraticCurveTo(5.4,-5.6,4.4,1.2).lineTo(2.6,2.4).lineTo(2.6,4.8).lineTo(-2.6,4.8).lineTo(-2.6,2.4).closePath().fill(15984585).stroke(r),n.circle(-1.9,-1.4,1.3).circle(1.9,-1.4,1.3).fill(t),n.moveTo(-.9,3).lineTo(-.9,4.8).moveTo(.9,3).lineTo(.9,4.8).stroke({...r,width:1});break;default:n.moveTo(-3.6,-5).lineTo(1.6,-5).lineTo(3.8,-2.8).lineTo(3.8,5).lineTo(-3.6,5).closePath().fill(16775920).stroke(r),n.moveTo(-1.8,-1.6).lineTo(2,-1.6).moveTo(-1.8,.8).lineTo(2,.8).moveTo(-1.8,3).lineTo(.8,3).stroke({...r,width:1})}let i=new k;return i.addChild(n),i}var fs=8222573;function ps(e,t,n,r){let i=[...new Set(t.map(n))].sort((e,t)=>t-e);for(let[a,o]of[[I,0],[r,Hr*2]])for(let r of i){for(let i of t)n(i)===r&&e.moveTo(i.a[0],i.a[1]).lineTo(i.b[0],i.b[1]);e.stroke({width:r-o,color:a,cap:`square`})}}function ms(e,t){if(!t.length)return;let n=([e,t],[n,r],i,a)=>[e-n*i-r*a,t-r*i+n*a,e+n*i-r*a,t+r*i+n*a,e+n*i+r*a,t+r*i-n*a,e-n*i+r*a,t-r*i-n*a];for(let[r,i]of t)e.poly(n(r,i,.33,.12));e.fill(I);for(let[r,i]of t)e.poly(n(r,i,.29,.075));e.fill(Ua);for(let[r,i]of t)e.poly(n(r,i,.018,.08));e.fill(I)}function hs(e){return ia.has(e.kind)||e.kind===`outfall`||e.kind===`exit`&&/grate/i.test(e.name??``)}var gs=class e{interior;sea;peek;ghost;style;tile;static names={};static paving=[1,1,1];static ways={};static renderer=null;static picked=null;static pickedAt=0;static notes=[];static notesOn=!0;container=new k;pickedRoom=new L;pickedName=new k;pickedSpot=null;pickedRi=-1;dim=new o(l.WHITE);yardDim=new L;dimmed=!1;plan=new k;ghostLayer=new k;ghostKey=``;labels=new k;level=0;labelSpots=[];marks=new k;npcs=[];markSpots=[];cam=null;yard=null;under=null;fields=new Map;runs=new WeakMap;rough=new Map;anchors=new WeakMap;light=[-Math.SQRT1_2,-Math.SQRT1_2];wallColor=I;warming=null;constructor(t,n,r=!1,i=!1,a={player:!1,doors:null},o=!1,s,c){this.interior=t,this.sea=n,this.peek=r,this.ghost=i,this.style=a,this.tile=o;for(let[e,t]of s??[])this.fields.set(e,t);this.dimmed=this.dim.visible=!r&&!i&&!o,this.dim.tint=this.hidesSurface?ns:1314828,this.dim.alpha=this.hidesSurface?1:this.underground?Da:.55,this.labels.visible=!r&&!i,this.marks.visible=!r&&!i&&!a.player,this.container.addChild(this.dim,this.yardDim,this.plan,this.pickedRoom,this.ghostLayer,this.labels,this.pickedName,this.marks),this.level=Math.max(0,Math.min(t.levels.length-1,c??t.entry_level));let[l,u]=[-Math.SQRT1_2,-Math.SQRT1_2],d=Math.round(Math.atan2(l*t.across[0]+u*t.across[1],l*t.axis[0]+u*t.axis[1])/(Math.PI/4))*(Math.PI/4);this.light=[Math.cos(d),Math.sin(d)],this.draw(),!r&&!i&&!o&&t.levels.length>1&&e.renderer&&(this.warming=this.warmLevels())}*warmLevels(){let t=Tn.for(e.renderer),n=this.level,r=this.interior.levels.map((e,t)=>t).filter(e=>e!==n).sort((e,t)=>Math.abs(e-n)-Math.abs(t-n)||e-t);for(let e of r){for(;this.underground&&!this.fields.has(e);)yield!1;for(let n of this.interior.levels[e].furniture){if(n.sprite||!this.drawnAsItem(n,e))continue;let r=this.level;this.level=e;try{t.get(this.itemKey(n),e=>this.drawItem(e,n),[n.x,n.y])}finally{this.level=r}yield!0}}}drawnAsItem(e,t=this.level){return this.underground&&(e.kind===`sewage`||e.kind===`lava`||e.kind===`mycelium`)||va.has(e.kind)||ya.has(e.kind)||e.kind===`winder`||e.kind===`stair_well`||e.kind===`platform`||e.kind===`balcony`||this.style.player&&e.kind===`key`||this.tile&&e.kind===`continues`?!1:!(this.style.player&&this.hiddenHazard(e,t))}hiddenHazard(e,t){return Ft(e.hazard)&&!this.style.hazards?.(Se(this.interior.id,t),this.interior.levels[t].furniture.indexOf(e))}get underground(){return/^[uwk]:/.test(this.interior.id)}get hidesSurface(){return this.underground&&this.dimmed}linkAt(e,t){let[n,r]=this.toGrid(e,t),[i,a]=[Math.floor(n),Math.floor(r)];return this.interior.levels[this.level].links?.find(e=>e.x===i&&e.y===a)?.to??null}roomAt(e,t){let n=this.interior,[r,i]=this.toGrid(e,t).map(Math.floor),a=r>=0&&i>=0&&r<n.nx&&i<n.ny?n.levels[this.level]?.cells[i*n.nx+r]??-1:-1;return a>=0?`r:${n.id}:${this.level}:${a}`:null}noteMoves(e,t){let n=this.roomAt(e,t);if(!n)return[];let r=Number(n.slice(n.lastIndexOf(`:`)+1)),i=this.toGrid(e,t),a=[Math.round(i[0]*100)/100,Math.round(i[1]*100)/100];return[{kind:`room`,label:`Notes on ${this.roomName(this.level,r)}`,id:n,at:[e,t]},{kind:`note`,label:`Add a note here`,site:this.interior.id,level:this.level,grid:a,at:[e,t]}]}movesAt(t,n){let r=this.interior,[i,a]=this.toGrid(t,n),[o,s]=[Math.floor(i),Math.floor(a)];if(o<0||s<0||o>=r.nx||s>=r.ny)return[];let c=r.levels[this.level],l=r.levels.length,u=[],d=this.toWorld(o+.5,s+.5),f=(e,t,n)=>({kind:`level`,label:`${$o(n??`go ${t}`)} to ${this.levelName(e)}`,level:e,from:r.id,at:d}),p=this.wayNear(c,i,a),m=p??Oa(c,o,s),h=p?void 0:c.links?.find(e=>e.far&&e.x===o&&e.y===s);h?.far&&u.push({kind:`site`,label:this.linkText(h),to:h.to,from:r.id,at:d,far:h.far});let g=p?this.wayLink(c,p):h?void 0:c.links?.find(e=>e.x===o&&e.y===s),_=g&&e.siteName(g.to);g&&u.push({kind:`site`,label:es(m?.name??`follow the way through`,_),to:g.to,from:r.id,at:d}),m&&!g&&!h&&(m.kind===`exit`?u.push({kind:`surface`,label:`Up to the surface (${m.name.toLowerCase()})`,at:d}):m.kind===`up`&&this.level+1<l?u.push(f(this.level+1,`up`,m.name)):m.kind===`down`&&this.level>0&&u.push(f(this.level-1,`down`,m.name)));let[v,y,b,x]=r.stairs;if(!this.underground&&c.has_stairs&&o>=v&&o<v+b&&s>=y&&s<y+x&&(this.level+1<l&&r.levels[this.level+1].has_stairs&&u.push(f(this.level+1,`up`,`stairs up`)),this.level>0&&r.levels[this.level-1].has_stairs&&u.push(f(this.level-1,`down`,`stairs down`))),!this.underground&&m?.kind===`winder`){let{up:e,down:t}=eo(r,this.level);e.has(`${o},${s}`)&&u.push(f(this.level+1,`up`,`up the winding stair`)),t.has(`${o},${s}`)&&u.push(f(this.level-1,`down`,`down the winding stair`))}if(!this.underground&&this.level===r.entry_level){let e=c.doors.find(e=>{if(e.kind!==`front`&&e.kind!==`back`&&e.kind!==`arch`)return!1;let[t,n]=[(e.a[0]+e.b[0])/2,(e.a[1]+e.b[1])/2];return Math.abs(i-t)<.9&&Math.abs(a-n)<.9});e&&u.push({kind:`surface`,label:e.kind===`arch`?`Leave by the carriage arch`:`Leave by the ${e.kind} door`,at:this.toWorld(...this.outside(e))})}return u}outside(e){let[t,n]=[(e.a[0]+e.b[0])/2,(e.a[1]+e.b[1])/2],[r,i]=e.a[0]===e.b[0]?[1,0]:[0,1],a=this.interior.levels[this.level],o=((e,t)=>{let[n,r]=[Math.floor(e),Math.floor(t)];return n>=0&&r>=0&&n<this.interior.nx&&r<this.interior.ny&&a.cells[r*this.interior.nx+n]>=0})(t+r*.5,n+i*.5)?-1:1;return[t+r*.5*o,n+i*.5*o]}linkTo(e){for(let t=0;t<this.interior.levels.length;t++){let n=this.interior.levels[t].links?.find(t=>t.to===e);if(n)return{level:t,x:n.x,y:n.y}}return null}get sewer(){return this.interior.id.startsWith(`w:`)}get currentLevel(){return this.level}setLevel(e){let t=this.interior.levels.length;this.level=Math.max(0,Math.min(t-1,e)),this.draw()}prefetch(e){if(this.underground)for(let t=0;t<this.interior.levels.length;t++)this.fields.has(t)||e(this.interior,t).then(e=>{!this.dead&&!this.fields.has(t)&&this.fields.set(t,e)})}redraw(){this.draw()}update(t){this.cam=t;let n=this.interior,[r,i]=t.worldToScreen(n.origin[0],n.origin[1]),a=5*t.ppf;for(let e of[this.plan,this.pickedRoom,this.ghostLayer])e.position.set(r,i),e.rotation=Math.atan2(n.axis[1],n.axis[0]),e.scale.set(a);if(this.under&&(this.under.uniforms.uniforms.uTime=performance.now()/1e3,this.under.uniforms.uniforms.uGrid=+!!rs),this.yard&&(this.yard.uniforms.uniforms.uPxPerSq=a,this.yard.uniforms.uniforms.uGrid=+!!rs),this.warming){let t=performance.now(),n=!1;for(;performance.now()-t<1.5;){let e=this.warming.next();if(e.done){this.warming=null;break}if(!e.value)break;n=!0}n&&Tn.for(e.renderer).flush()}let o=Math.hypot(t.width,t.height);this.dim.position.set((t.width-o)/2,(t.height-o)/2),this.dim.width=this.dim.height=o;let s=this.interior.yard,c=this.dimmed&&s?.length===4&&!this.underground&&(this.interior.levels[this.level]?.z??-1)>=0;this.dim.visible=this.dimmed&&!c,this.yardDim.visible=c,c&&(this.yardDim.clear(),this.yardDim.rect(this.dim.position.x,this.dim.position.y,o,o).fill({color:this.dim.tint,alpha:this.dim.alpha}),this.yardDim.poly(s.flatMap(([e,n])=>t.worldToScreen(...this.toWorld(e,n)))).cut());for(let e of this.labelSpots){e.text.rotation=-t.turn;let n=this.toWorld(e.x,e.y),[r,i]=t.worldToScreen(n[0],n[1]);e.text.position.set(r,i),e.text.visible=e.min*a>70&&e.ri!==this.pickedRi}if(this.placeWays(t,a),this.pickedSpot){this.pickedName.position.set(...t.worldToScreen(...this.toWorld(...this.pickedSpot))),this.pickedName.rotation=-t.turn,!e.pickedAt&&a>=12&&(e.pickedAt=performance.now());let n=e.pickedAt?(performance.now()-e.pickedAt)/1e3:as;this.pickedRoom.alpha=n<as?.45+.55*Math.cos(n*Math.PI*2/1.6)**2:1}this.placeMarks(t)}placeMarks(e){for(let t of this.markSpots){let n=this.toWorld(t.x,t.y);t.node.position.set(...e.worldToScreen(n[0],n[1])),t.node.rotation=-e.turn}}setNpcs(e){JSON.stringify(e)!==JSON.stringify(this.npcs)&&(this.npcs=e,this.drawMarks())}npcSpot(e){if(e.at)return this.toGrid(e.at[0],e.at[1]);let t=this.interior.levels[e.level],n=t?.rooms.reduce((e,t)=>t.squares>e.squares&&t.kind!==`floor`?t:e,t.rooms[0]);return n?[n.center[0],n.center[1]+1.2]:[this.interior.nx/2,this.interior.ny/2]}drawMarks(){if(this.marks.removeChildren().forEach(e=>e.destroy({children:!0})),this.markSpots=[],!this.marks.visible)return;let t=new U({fontFamily:[`Palatino Linotype`,`Georgia`,`serif`],fontSize:12,fontWeight:`bold`,fill:`#fde68a`,stroke:{color:`#2a1f14`,width:3,join:`round`}}),n=this.npcs.filter(e=>e.level===this.level),r=new Map;for(let e of n){let[n,i]=this.npcSpot(e),a=`${Math.round(n)},${Math.round(i)}`,o=r.get(a)??0;r.set(a,o+1);let s=new k,c=new L().circle(0,0,7).fill(11817737).stroke({width:2,color:16639626}).moveTo(-2.5,-1).lineTo(0,-4).lineTo(2.5,-1).stroke({width:1.5,color:16639626}),l=new Tt({text:e.name,style:t,anchor:{x:.5,y:0},resolution:2});l.position.set(0,8),s.addChild(c,l),this.marks.addChild(s),this.markSpots.push({node:s,x:n+o*1.2,y:i})}if(e.notesOn)for(let t of e.notes){if(t.site!==this.interior.id||t.level!==this.level)continue;let e=ds(t.glyph);this.marks.addChild(e),this.markSpots.push({node:e,x:t.at[0],y:t.at[1],note:t.id})}}drawNotes(){this.drawMarks(),this.cam&&this.placeMarks(this.cam)}noteAt(e,t){if(!this.cam||!this.marks.visible||!this.container.visible)return null;let[n,r]=this.cam.worldToScreen(e,t),i=null,a=14;for(let e of this.markSpots){if(!e.note)continue;let t=Math.hypot(e.node.position.x-n,e.node.position.y-r);t<a&&([i,a]=[e.note,t])}return i}drawPicked(){let t=this.pickedRoom.clear();this.pickedName.removeChildren().forEach(e=>e.destroy()),[this.pickedSpot,this.pickedRi]=[null,-1];let n=/^r:(.+):(\d+):(\d+)$/.exec(e.picked??``);if(!n||n[1]!==this.interior.id||Number(n[2])!==this.level||this.peek||this.ghost||this.style.player)return;let r=Number(n[3]),{nx:i,ny:a}=this.interior,o=this.interior.levels[this.level],s=o?.cells;if(!s||!o.rooms[r])return;let c=(e,t)=>e>=0&&t>=0&&e<i&&t<a&&s[t*i+e]===r,l=null;for(let e=0;e<a;e++)for(let n=0;n<i;n++)c(n,e)&&(t.rect(n,e,1,1),l??=[n+.5,e+.5]);t.fill({color:16105546,alpha:.2});let u=()=>{for(let e=0;e<a;e++)for(let n=0;n<i;n++)c(n,e)&&(c(n,e-1)||t.moveTo(n,e).lineTo(n+1,e),c(n,e+1)||t.moveTo(n,e+1).lineTo(n+1,e+1),c(n-1,e)||t.moveTo(n,e).lineTo(n,e+1),c(n+1,e)||t.moveTo(n+1,e).lineTo(n+1,e+1))};if(u(),t.stroke({width:.42,color:2760468,alpha:.6,cap:`square`}),u(),t.stroke({width:.22,color:16172115,cap:`square`}),!l)return;let d=o.rooms[r].center;this.pickedSpot=c(Math.floor(d[0]),Math.floor(d[1]))?[d[0],d[1]]:l,this.pickedRi=r;let f=new U({fontFamily:[`Palatino Linotype`,`Georgia`,`serif`],fontSize:14,fontStyle:`italic`,fontWeight:`bold`,fill:`#fcd56a`,stroke:{color:`#2a1f14`,width:4,join:`round`}});this.pickedName.addChild(new Tt({text:this.roomName(this.level,r),style:f,anchor:.5,resolution:2}))}toWorld(e,t){let n=this.interior;return[n.origin[0]+(n.axis[0]*e+n.across[0]*t)*5,n.origin[1]+(n.axis[1]*e+n.across[1]*t)*5]}toGrid(e,t){let n=this.interior,r=e-n.origin[0],i=t-n.origin[1];return[(r*n.axis[0]+i*n.axis[1])/5,(r*n.across[0]+i*n.across[1])/5]}inspect(e,t){let n=this.interior,r=n.levels[this.level];if(!r)return null;let[i,a]=this.toGrid(e,t),o=Math.floor(i),s=Math.floor(a);if(o<0||s<0||o>=n.nx||s>=n.ny)return null;let c=r.cells[s*n.nx+o];if(c<0||!r.rooms[c])return null;let l=o>=n.stairs[0]&&o<n.stairs[0]+n.stairs[2]&&s>=n.stairs[1]&&s<n.stairs[1]+n.stairs[3],u=Oa(r,o,s),d=null;if(u){let e=r.links?.some(e=>e.x===o&&e.y===s),t=[u.blocks_move?`blocks movement`:`passable`,u.height_ft>=5?`${u.height_ft} ft tall`:``,u.hazard??``,e?`double-click to follow`:``].filter(Boolean).join(` · `);d={name:this.itemName(u),cover:wa[u.cover],notes:t}}else l&&(d={name:`stairs`,cover:wa[0],notes:`difficult terrain`});let f=Pt(r,n.nx,n.ny,o,s);f&&(d=d?{...d,cover:`${d.cover}; ${f.cover}`,notes:[d.notes,f.note].filter(Boolean).join(` · `)}:{name:`lip`,cover:f.cover,notes:f.note});let p=r.elevation_ft+Nt(r,n.nx,n.ny,o,s);return{elevationFt:Math.round(p-this.sea),tier:Math.floor((p-this.sea)/5),surface:`${this.roomName(this.level,c)} (${this.levelName(this.level)})`,object:d}}dead=!1;destroy(){this.dead=!0,this.container.destroy({children:!0}),this.freeUnder(),this.freeYard()}freeYard(){this.yard&&=(this.yard.shader.destroy(),this.yard.geometry.destroy(),null)}freeUnder(){this.under&&=(this.under.shader.destroy(),this.under.sources.forEach(e=>e.destroy()),null)}drawUnderground(e){let t=this.interior,{nx:n,ny:r}=t;this.freeUnder();let a=this.fields.get(this.level);a||this.fields.set(this.level,a=Ui(t,this.level));let{w:o,h:s,pad:c,data:l,cells:u,liquidKind:d,shapes:p,shapeCount:m,cave:g,caverns:_,mat:v,terrain:y,dist:b,lift:x}=a,S=xi.has(t.function),C=new i({resource:l,width:o,height:s,format:`rgba8unorm`,alphaMode:`no-premultiply-alpha`,scaleMode:S?`nearest`:`linear`,addressMode:`clamp-to-edge`}),w=new i({resource:u,width:n,height:r,format:`rgba8unorm`,alphaMode:`no-premultiply-alpha`,scaleMode:`nearest`}),T=new i({resource:p,width:Math.max(1,m),height:2,format:`rgba8unorm`,alphaMode:`no-premultiply-alpha`,scaleMode:`nearest`}),E=new i({resource:g??new Uint8Array(4),width:g?n*4:1,height:g?r*4:1,format:`rgba8unorm`,alphaMode:`no-premultiply-alpha`,scaleMode:`linear`,addressMode:`clamp-to-edge`}),D=new i({resource:y??new Uint8Array(4),width:y?n*4:1,height:y?r*4:1,format:`rgba8unorm`,alphaMode:`no-premultiply-alpha`,scaleMode:`linear`,addressMode:`clamp-to-edge`}),O=new i({resource:x?.data??new Uint8Array(4),width:x?n*x.res:1,height:x?r*x.res:1,format:`rgba8unorm`,alphaMode:`no-premultiply-alpha`,scaleMode:`linear`,addressMode:`clamp-to-edge`}),k=new i({resource:b,width:(n+8)*4,height:(r+8)*4,format:`r8unorm`,alphaMode:`no-premultiply-alpha`,scaleMode:`linear`,addressMode:`clamp-to-edge`}),A=this.tile?0:4,[j,ee]=[-Math.SQRT1_2,-Math.SQRT1_2],M=Wn(t.function,t.theme,t.look),N=new h({uTheme:{value:M.style,type:`f32`},uStone:{value:new Float32Array(M.stone),type:`vec3<f32>`},uCoping:{value:new Float32Array(M.coping),type:`vec3<f32>`},uRock:{value:new Float32Array(M.rock),type:`vec3<f32>`},uLook:{value:M.feel,type:`f32`},uTint:{value:new Float32Array(M.tint),type:`vec3<f32>`},uGrow:{value:A,type:`f32`},uN:{value:new Float32Array([n,r]),type:`vec2<f32>`},uPad:{value:c,type:`f32`},uLight:{value:new Float32Array([j*t.axis[0]+ee*t.axis[1],j*t.across[0]+ee*t.across[1]]),type:`vec2<f32>`},uTime:{value:0,type:`f32`},uRough:{value:Si(t.function),type:`f32`},uSquare:{value:+!!S,type:`f32`},uLiquid:{value:d,type:`f32`},uGhost:{value:+!!this.ghost,type:`f32`},uGridAlpha:{value:e.natural?.2:.28,type:`f32`},uGrid:{value:+!!rs,type:`f32`},uOrigin:{value:new Float32Array(this.tile?[ts(t.origin[0]/5),ts(t.origin[1]/5)]:[0,0]),type:`vec2<f32>`},uShapeCount:{value:m,type:`f32`},uCaverns:{value:+!!_,type:`f32`},uMat:{value:+!!v,type:`f32`},uHasTerrain:{value:+!!y,type:`f32`},uHasLift:{value:+!!x,type:`f32`}}),P=new f({glProgram:Ta,resources:{uField:C,uCells:w,uShapes:T,uCave:E,uTerrain:D,uLift:O,uDist:k,uNoise:gn(),under:N}}),F=new ke({geometry:Zo(),shader:P});F.position.set(-A,-A),F.scale.set(n+2*A,r+2*A),this.plan.addChild(F),this.under={uniforms:N,sources:[C,w,T,E,D,O,k],shader:P,mesh:F,level:this.level}}draw(){let t=this.interior,n=t.levels[this.level],r=this.underground&&this.under&&this.under.level===this.level?this.under.mesh:null;for(let e of this.plan.removeChildren())e!==r&&e.destroy();if(r&&this.plan.addChild(r),this.freeYard(),this.labels.removeChildren().forEach(e=>e.destroy()),this.labelSpots=[],this.drawMarks(),this.drawPicked(),this.underground&&!r&&this.drawUnderground(n),this.ghost)return;let i=new L;this.plan.addChild(i);let{nx:a,ny:o}=t,s=e=>n.rooms[e].kind===`inn yard`||n.rooms[e].kind===`dirt yard`?-1:ja(n.rooms[e].kind,n.z,n.natural,n.rooms[e].raise_ft),c=this.underground?null:ci(t,this.level);this.underground||this.drawBelow(i,c);let l=!this.underground&&n.z===0?t.levels.find(e=>e.z===1):void 0;if(l){let r=(e,t,r)=>{if(e<0||t<0||e>=a||t>=o)return!1;let i=n.cells[t*a+e];return i>=0&&n.rooms[i].kind===r&&l.cells[t*a+e]>=0},s=!1;for(let e=0;e<o;e++)for(let t=0;t<a;t++)r(t,e,`dirt yard`)&&(i.rect(t,e,1,1),s=!0);s&&i.fill(9403487);let c=[],u=[];for(let e=0;e<o;e++)for(let t=0;t<a;t++){let r=n.cells[e*a+t];if(r<0||n.rooms[r].kind!==`inn yard`)continue;let i=c.length/2;c.push(t,e,t+1,e,t+1,e+1,t,e+1),u.push(i,i+1,i+2,i,i+2,i+3)}if(c.length){let n=e=>(e%512+512)%512,r=new b({attributes:{aPosition:{buffer:new Float32Array(c),format:`float32x2`},aUV:{buffer:new Float32Array(c),format:`float32x2`}},indexBuffer:new Uint32Array(u)}),i=new h({uOff:{value:new Float32Array([n(t.origin[0]/5),n(t.origin[1]/5)]),type:`vec2<f32>`},uAxis:{value:new Float32Array(t.axis),type:`vec2<f32>`},uAcross:{value:new Float32Array(t.across),type:`vec2<f32>`},uPxPerSq:{value:this.cam?5*this.cam.ppf:16,type:`f32`},uStone:{value:new Float32Array(Array.from(e.paving).slice(0,3)),type:`vec3<f32>`},uShade:{value:.6,type:`f32`},uGrid:{value:+!!rs,type:`f32`}}),a=new f({glProgram:Ea,resources:{uNoise:gn(),yard:i}}),o=new ke({geometry:r,shader:a});this.plan.addChildAt(o,0),this.yard={uniforms:i,shader:a,geometry:r}}}let u=c?.real?c.parts:null,d=this.underground?null:si(t,this.level);if(c){let e=Po[n.rooms.find(e=>oi.has(e.kind))?.kind??``]??9325624;Vr(i,c,n,s,Ia,d?()=>Vo(i,d,li(t,this.level)?.find((e,t)=>n.doors[t].kind===`front`)??null,e):void 0)}else if(!this.underground){for(let e=0;e<o;e++)for(let t=0;t<a;t++){let r=n.cells[e*a+t];r>=0&&s(r)>=0&&i.rect(t,e,1,1).fill(s(r))}for(let e=0;e<o;e++)for(let t=0;t<a;t++){let r=n.cells[e*a+t];if(r>=0&&s(r)>=0)for(let[n,a]of Ia(t,e,s(r)))i.moveTo(n[0],n[1]).lineTo(a[0],a[1])}i.stroke({width:.03,color:0,alpha:.25});for(let e=0;e<o;e++)for(let t=0;t<a;t++){let r=n.cells[e*a+t];r>=0&&s(r)>=0&&i.rect(t,e,1,1)}i.stroke({width:.04,color:0,alpha:.35})}if(!this.underground){for(let e=0;e<o;e++)for(let t=0;t<a;t++){let r=n.cells[e*a+t];if(!(r<0||n.rooms[r].raise_ft<=0))for(let[s,c]of[[1,0],[-1,0],[0,1],[0,-1]]){let l=t+s>=0&&t+s<a&&e+c>=0&&e+c<o?n.cells[(e+c)*a+t+s]:-1;if(l>=0&&n.rooms[l].raise_ft<n.rooms[r].raise_ft){let[n,r,a,o]=s===1?[t+1,e,t+1,e+1]:s===-1?[t,e,t,e+1]:c===1?[t,e+1,t+1,e+1]:[t,e,t+1,e];i.moveTo(n,r).lineTo(a,o)}}}i.stroke({width:.18,color:I}),Eo(i,n,a,o,c)}let[p,m,g,_]=t.stairs,v=!!u&&[[p,m],[p+g,m],[p,m+_],[p+g,m+_]].some(e=>ar(e,u)<.224),y=n.rooms.some(e=>e.kind===`roof terrace`)&&t.levels.filter(e=>e.z>=0).length<=2,x=e=>{if(y){let t=g>=_;e.rect(p+.08,m+.08,g-.16,_-.16).fill(6176808).stroke({width:.06,color:I}),e.rect(p+.18,m+.18,g-.36,_-.36).fill(2365970);let[n,r]=t?[m+.34,m+_-.34]:[p+.34,p+g-.34];for(let i of[n,r])t?e.moveTo(p+.2,i).lineTo(p+g-.2,i):e.moveTo(i,m+.2).lineTo(i,m+_-.2);e.stroke({width:.06,color:10253392});let i=Math.max(2,Math.round(Math.max(g,_)*2.5));for(let a=1;a<i;a++){let o=(t?p+.2:m+.2)+a/i*((t?g:_)-.4);t?e.moveTo(o,n).lineTo(o,r):e.moveTo(n,o).lineTo(r,o)}e.stroke({width:.045,color:8806460});return}e.rect(p,m,g,_).fill(8022616);let n=g>=_,r=Math.max(g,_)*3;for(let t=1;t<r;t++){let i=t/r;n?e.moveTo(p+i*g,m).lineTo(p+i*g,m+_):e.moveTo(p,m+i*_).lineTo(p+g,m+i*_)}e.stroke({width:.05,color:I,alpha:.7}),e.rect(p,m,g,_).stroke({width:.08,color:I});let i=this.level+1<t.levels.length&&t.levels[this.level+1].has_stairs,a=this.level>0&&t.levels[this.level-1].has_stairs,o=t=>{let r=p+g/2,o=m+_/2,s=(n?g:_)*.35,[c,l]=n?[t,0]:[0,t],u=i&&a?t===1?.18:-.18:0,[d,f]=n?[0,u]:[u,0];e.moveTo(r-c*s+d,o-l*s+f).lineTo(r+c*s+d,o+l*s+f),e.moveTo(r+c*s+d,o+l*s+f).lineTo(r+c*(s-.25)-l*.18+d,o+l*(s-.25)+c*.18+f),e.moveTo(r+c*s+d,o+l*s+f).lineTo(r+c*(s-.25)+l*.18+d,o+l*(s-.25)-c*.18+f)};i&&o(1),a&&o(-1),e.stroke({width:.09,color:15918792})};n.has_stairs&&!v&&x(i),this.underground||po(i,t,this.level),this.underground||Co(i,t,this.level);let S=e.renderer?Tn.for(e.renderer):null,C=new k;for(let e of this.underground?[ya]:[va,ya])for(let t of n.furniture)e.has(t.kind)&&this.drawTerrain(i,t);for(let e of[...n.furniture].sort((e,t)=>+ve.has(t.kind)-ve.has(e.kind))){if(!this.drawnAsItem(e))continue;if(e.sprite&&S){let t=this.pictureOf(e);t?C.addChild(t):this.drawItem(i,e);continue}if(!S){this.drawItem(i,e);continue}let t=S.get(this.itemKey(e),t=>this.drawItem(t,e),[e.x,e.y]);t&&C.addChild(this.itemSprite(e,t))}if(S){if(S.flush(),this.plan.addChild(C),u){let e=new L;for(let t of u)e.poly(t.flatMap(e=>e)).fill(16777215);this.plan.addChild(e),C.mask=e}i=new L,this.plan.addChild(i)}else C.destroy();let w=li(t,this.level),T=this.wallColor=Ha(t.function),E=c&&n.z>=0?Zr(c,n):[],D=null;if(this.underground){let e=ui(n,a,o);for(let[t,n]of e)i.moveTo(t[0],t[1]).lineTo(n[0],n[1]);i.stroke({width:.3,color:7301729,cap:`square`});for(let[t,n]of e)i.moveTo(t[0],t[1]).lineTo(n[0],n[1]);if(i.stroke({width:.08,color:I,alpha:.6,cap:`square`}),xi.has(t.function)){if(n.rooms.some(e=>e.shape)){let{index:e}=ni(n,a,o),t=(t,r)=>t>=0&&r>=0&&t<a&&r<o&&n.cells[r*a+t]>=0&&ri(e[r*a+t]),r=(e,t)=>e<0||t<0||e>=a||t>=o||n.cells[t*a+e]<0;for(let e=0;e<=o;e++)for(let n=0;n<=a;n++)n<a&&(t(n,e-1)&&r(n,e)||r(n,e-1)&&t(n,e))&&i.moveTo(n,e).lineTo(n+1,e),e<o&&(t(n-1,e)&&r(n,e)||r(n-1,e)&&t(n,e))&&i.moveTo(n,e).lineTo(n,e+1)}else for(let e of n.walls)e.exterior&&i.moveTo(e.a[0],e.a[1]).lineTo(e.b[0],e.b[1]);i.stroke({width:.08,color:I,alpha:.85,cap:`square`,join:`miter`})}}else if(c&&w){let e=Ur(c,n),r=e=>this.style.player&&n.doors[e].kind===`secret`&&!!this.style.doors&&!this.style.doors(Se(t.id,this.level),e).found&&!this.style.doors(Se(t.id,this.level),e).open,l=w.map((e,t)=>r(t)?{...e,inner:void 0,outer:void 0,threshold:void 0}:e),u=ei(c,n,l,E),[f,p]=[n.roof?.45:.28,d?0:.45];Wr(i,e,`ink`,I),u.paint(i,f,p,I),Wr(i,e,`tone`,T),u.paint(i,f-Hr*2,p-Hr*2,T,Hr);let m=u.kept;d&&Uo(i,d,l.filter(e=>e.out&&e.outer)),D=c.real?m.filter(e=>{let[t,r]=[(e.a[0]+e.b[0])/2-e.out[0]*(q+.4),(e.a[1]+e.b[1])/2-e.out[1]*(q+.4)],[i,s]=[Math.floor(t),Math.floor(r)],c=i>=0&&s>=0&&i<a&&s<o?n.cells[s*a+i]:-1;return c>=0&&La.has(n.rooms[c].kind)}):null,c.real||ps(i,n.walls.filter(e=>e.exterior),()=>.45,T);for(let e of l)e.threshold&&e.room!==void 0&&ti(i,e.threshold,s(e.room),I);for(let e of E)e.splay&&ti(i,e.splay,s(e.room),I)}else ps(i,n.walls.filter(e=>!e.rail&&!e.arcade),e=>e.exterior||n.roof?.45:.28,T);if(this.underground||Oo(i,n,a,o,c),this.underground||ko(i,n,a,o,!!c?.real),this.underground||Mo(i,n,a,o),n.has_stairs&&v&&x(i),D?.length){let e=.75;for(let t of D){let n=Math.hypot(t.b[0]-t.a[0],t.b[1]-t.a[1]),[r,a]=[(t.b[0]-t.a[0])/n,(t.b[1]-t.a[1])/n];for(;e<n;e+=1){let[n,o]=[t.a[0]+r*e,t.a[1]+a*e],s=(e,[t,n])=>[-1,1].flatMap(r=>[-1,1].map(i=>[e[0]+t*.22*r-n*.22*i,e[1]+n*.22*r+t*.22*i])),l=(e,t)=>s(e,t).every(e=>ar(e,c.parts)>=-q-.001),u=[tr([n,o],c.parts),[r,a]].map(e=>({t:e,at:hr([n,o],e,.22,.22,c.parts)})).find(e=>Math.hypot(e.at[0]-n,e.at[1]-o)<=.2&&l(e.at,e.t));if(!u)continue;let[d,f]=u.at,[p,m]=u.t;i.poly([d-p*.22-m*.22,f-m*.22+p*.22,d+p*.22-m*.22,f+m*.22+p*.22,d+p*.22+m*.22,f+m*.22-p*.22,d-p*.22+m*.22,f-m*.22-p*.22])}e-=n}i.fill(fs).stroke({width:.025,color:I,join:`miter`})}else if(n.roof&&!n.rooms.some(e=>e.kind===`roof terrace`)&&!So(n)){for(let e of n.walls){if(!e.exterior)continue;let t=Math.abs(e.b[0]-e.a[0])+Math.abs(e.b[1]-e.a[1]),n=Math.sign(e.b[0]-e.a[0]),r=Math.sign(e.b[1]-e.a[1]);for(let a=.25;a<t;a+=1){let t=e.a[0]+n*a,o=e.a[1]+r*a;i.rect(t-.22+n*.12,o-.22+r*.12,.44,.44)}}i.fill(fs).stroke({width:.025,color:I,join:`miter`})}if(this.underground||wo(i,t,this.level,w),this.underground)for(let e of n.furniture)e.kind!==`niche`||e.sprite||this.wallAnchor(e)||!this.rockBehind(e)||j().nicheMouth(i,e,this.light,this.propWall(e));if(n.z>=0){let e=c?E.map(e=>[e.at,e.tangent]):n.windows.map(([e,t,n,r])=>[[(e+n)/2,(t+r)/2],e===n?[0,1]:[1,0]]);ms(i,e)}let O=this.style.doors,A=Se(t.id,this.level),ee=n.doors.map((e,t)=>w?{...e,a:w[t].a,b:w[t].b}:e);ee.forEach((e,t)=>{O&&e.kind!==`arch`&&this.drawPlayDoor(i,e,O(A,t),!!w?.[t].moved)});for(let[e,t]of(O?[]:ee).entries()){if(t.kind===`arch`)continue;if(t.kind===`portcullis`){this.drawPortcullis(i,t,!1);continue}if(t.kind===`secret`){let[e,n]=t.a,[r,a]=t.b;for(let t=0;t<1;t+=.34)i.moveTo(e+(r-e)*t,n+(a-n)*t).lineTo(e+(r-e)*(t+.18),n+(a-n)*(t+.18));i.stroke({width:.14,color:9647082,alpha:.85});continue}if(t.kind===`front`&&d){Wo(i,t,!1,d);continue}let n=t.kind===`front`?5913114:8017200;if(w?.[e].moved){let e=Math.hypot(t.b[0]-t.a[0],t.b[1]-t.a[1]),[r,a]=[(t.b[0]-t.a[0])/e,(t.b[1]-t.a[1])/e],[o,s]=[-a,r],c=Math.atan2(s,o);i.moveTo(t.a[0],t.a[1]).lineTo(t.b[0],t.b[1]).stroke({width:.12,color:n}),i.moveTo(t.a[0],t.a[1]).lineTo(t.a[0]+(o*.9+r*.1)*e,t.a[1]+(s*.9+a*.1)*e).stroke({width:.1,color:n}),i.arc(t.a[0],t.a[1],.9*e,c-.2,c).stroke({width:.03,color:I,alpha:.5});continue}let[r,a]=t.a,[o,s]=t.b,c=r===o,l=c?r+.9:r+.1,u=c?a+.1:a+.9;i.moveTo(r,a).lineTo(o,s).stroke({width:.12,color:n}),i.moveTo(r,a).lineTo(l,u).stroke({width:.1,color:n}),i.arc(r,a,.9,c?0:Math.PI/2-.2,c?.2:Math.PI/2).stroke({width:.03,color:I,alpha:.5})}this.style.player||ee.forEach((e,t)=>{if(!e.lock)return;let n=O?O(A,t):null;n?.open||xa(i,(e.a[0]+e.b[0])/2,(e.a[1]+e.b[1])/2,ga(e.lock),!!n?.unlocked)});let M=!this.style.player||!this.style.roomNames||this.style.roomNames(),N=new U({fontFamily:[`Palatino Linotype`,`Georgia`,`serif`],fontSize:12,fontStyle:`italic`,fill:`#f5ecd6`,stroke:{color:`#2a1f14`,width:3,join:`round`}});n.rooms.forEach((e,t)=>{if(!M)return;let r=Math.floor(e.center[0]),i=Math.floor(e.center[1]);if(e.squares<4||n.cells[i*a+r]!==t||e.kind===`floor`||e.kind===`open to below`||e.kind===`roof`||e.kind===`junction`&&e.squares<=9||e.kind===`lamp room`||this.tile&&(e.kind===`sewer tunnel`||e.kind===`service passage`))return;let o=new Tt({text:this.roomName(this.level,t),style:N,anchor:.5,resolution:2});this.labels.addChild(o);let s=oi.has(e.kind)?.5*Math.sqrt(e.squares/Math.PI)+.5:0;this.labelSpots.push({text:o,x:e.center[0],y:e.center[1]+s,min:Math.sqrt(e.squares),ri:t})}),this.wayLabels(n)}drawBelow(t,n){let r=this.interior,i=r.levels[this.level],{nx:a,ny:o}=r,s=(e,t)=>e.cells[t]>=0&&e.rooms[e.cells[t]].kind===`open to below`,c=new Int16Array(a*o).fill(-1),l=!1;for(let e=0;e<a*o;e++)if(s(i,e)){for(let t=this.level-1;t>=0&&!(r.levels[t].cells[e]<0);t--)if(!s(r.levels[t],e)){c[e]=t,l=!0;break}}if(!l)return;let u=new k;this.plan.addChildAt(u,this.plan.getChildIndex(t)+1);let d=new L;u.addChild(d);let f=To(i,n),p=e=>{for(let t of f.values())e.poly(t.flatMap(e=>e));for(let t=0;t<a*o;t++)c[t]>=0&&!f.has(i.cells[t])&&e.rect(t%a,Math.floor(t/a),1,1)},m=new L,h=e=>{let t=c[e];if(t<0)return null;let n=r.levels[t],i=n.cells[e],a=ja(n.rooms[i].kind,n.z,n.natural,n.rooms[i].raise_ft);return a<0?10327948:a},g=new Map;for(let e=0;e<a*o;e++){let t=h(e);if(t!==null){g.set(e,t);continue}if(!f.size)continue;let[n,r]=[e%a,Math.floor(e/a)];for(let[t,s]of[[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]]){let c=(r+s)*a+n+t,l=n+t>=0&&r+s>=0&&n+t<a&&r+s<o&&f.has(i.cells[c])?h(c):null;if(l!==null){g.set(e,l);break}}}for(let[e,t]of g)d.rect(e%a,Math.floor(e/a),1,1).fill(t);p(m),m.fill(16777215);for(let[e,t]of g)for(let[n,r]of Ia(e%a,Math.floor(e/a),t))d.moveTo(n[0],n[1]).lineTo(r[0],r[1]);d.stroke({width:.03,color:0,alpha:.25});let _=e.renderer?Tn.for(e.renderer):null,v=new k,y=new Set;for(let e=0;e<a*o;e++)c[e]>=0&&y.add(c[e]);let b=this.level;for(let e of y){this.level=e;for(let t of r.levels[e].furniture){let n=!1;for(let r=t.y;r<t.y+t.h&&!n;r++)for(let i=t.x;i<t.x+t.w&&!n;i++)n=i<a&&r<o&&c[r*a+i]===e;if(!n||this.style.player&&(this.hiddenHazard(t,e)||t.kind===`key`))continue;if(!_||t.sprite){this.drawItem(d,t);continue}let r=_.get(this.itemKey(t),e=>this.drawItem(e,t),[t.x,t.y]);r&&v.addChild(this.itemSprite(t,r))}}this.level=b,_?.flush(),u.addChild(v),u.addChild(m),u.mask=m;let x=new L;p(x),x.fill({color:1709586,alpha:.42}),u.addChild(x)}drawPlayDoor(e,t,n,r=!1){if(t.kind===`portcullis`)return this.drawPortcullis(e,t,!!n.open);let i=t.kind===`front`?si(this.interior,this.level):null;if(i)return Wo(e,t,!!n.open,i);let[a,o]=t.a,[s,c]=t.b,l=t.kind===`secret`;if(l&&!n.found&&!n.open){if(this.style.player){if(r)return;this.underground?(e.moveTo(a,o).lineTo(s,c).stroke({width:.3,color:7301729,cap:`square`}),e.moveTo(a,o).lineTo(s,c).stroke({width:.08,color:I,alpha:.6,cap:`square`})):ps(e,[t],()=>.28,this.wallColor);return}for(let t=0;t<1;t+=.34)e.moveTo(a+(s-a)*t,o+(c-o)*t).lineTo(a+(s-a)*(t+.18),o+(c-o)*(t+.18));e.stroke({width:.14,color:9647082,alpha:.85});return}let u=l?7032698:t.kind===`front`?5913114:8017200;if(!n.open){e.moveTo(a,o).lineTo(s,c).stroke({width:.26,color:I,cap:`butt`}),e.moveTo(a,o).lineTo(s,c).stroke({width:.16,color:u,cap:`butt`});return}let d=Math.atan2(c-o,s-a),f=d-Math.PI/2,p=Math.hypot(s-a,c-o)*.95;e.moveTo(a,o).lineTo(a+Math.cos(f)*p,o+Math.sin(f)*p).stroke({width:.12,color:u}),e.arc(a,o,p,f,d).stroke({width:.03,color:I,alpha:.5})}drawPortcullis(e,t,n){let[r,i]=t.a,a=Math.hypot(t.b[0]-r,t.b[1]-i);if(a<1e-6)return;let[o,s]=[(t.b[0]-r)/a,(t.b[1]-i)/a],c=-s*this.light[0]+o*this.light[1]>0?-1:1,[l,u]=[-s*c,o*c],d=(e,t)=>[r+o*e+l*t,i+s*e+u*t],f=(e,t,n,r)=>[...d(e,n),...d(t,n),...d(t,r),...d(e,r)],p=Math.max(4,Math.round(a*5)),m=Array.from({length:p},(e,t)=>.06+(a-.12)*(t+.5)/p);if(n){let t=f(.1,a-.1,-.045,.045);e.poly(t).fill(788743).stroke({width:.03,color:I,join:`miter`});let n=Math.max(3,Math.min(4,Math.round(a*3.2))),r=Array.from({length:n},(e,t)=>.2+(a-.4)*(t+.5)/n);for(let t of r)e.moveTo(...d(t,-.035)).lineTo(...d(t,.035));e.stroke({width:.05,color:X[1],cap:`butt`});for(let[t,n]of[[-.07,.07],[a-.07,a+.07]])e.poly(f(t,n,-.17,.17)).fill(10787978).stroke({width:.045,color:I,join:`miter`}),e.poly(f(t+.035,n-.035,-.12,.12)).fill(12761768);return}e.poly(f(-.06,.08,-.16,.16)).fill({color:I,alpha:.9}),e.poly(f(a-.08,a+.06,-.16,.16)).fill({color:I,alpha:.9}),e.poly(f(.04,a-.04,.08,.3)).fill({color:I,alpha:.2});let h=(t,n)=>{for(let t of m)e.moveTo(...d(t,-.21)).lineTo(...d(t,.18));e.stroke({width:t,color:n,cap:`butt`})},g=(t,n)=>{for(let t of[-.12,.08])e.moveTo(...d(0,t)).lineTo(...d(a,t));e.stroke({width:t,color:n,cap:`butt`})};h(.1,I),g(.1,I),h(.055,X[1]),g(.058,X[0]);for(let t of[-.12,.08])e.moveTo(...d(.03,t-.014)).lineTo(...d(a-.03,t-.014));e.stroke({width:.016,color:X[2],alpha:.9});for(let t of m)e.moveTo(...d(t-.014,-.19)).lineTo(...d(t-.014,.16));e.stroke({width:.012,color:X[2],alpha:.7});for(let t of m)e.poly([...d(t-.05,.17),...d(t+.05,.17),...d(t,.32)]);e.fill(X[1]).stroke({width:.018,color:I,join:`miter`});for(let t of m)e.circle(...d(t,-.12),.022);e.fill(X[2])}autoBack(e){let t={...e,back:void 0},n=this.sharedKind(e.kind);return n?te.has(n)?da(this.backSide({...t,kind:n})):null:hs(e)?da(this.propWall(t)):aa.has(e.kind)?da(this.backWall(t)):null}setGhost(t,n=`ok`){let r=t?`${this.itemKey(t)}|${t.x},${t.y}|${t.sprite??0}|${t.back??``}|${n}`:``;if(r===this.ghostKey||(this.ghostKey=r,this.ghostLayer.removeChildren().forEach(e=>e.destroy()),!t))return;let i=e.renderer?Tn.for(e.renderer):null,a=t.sprite&&i?this.pictureOf(t):null;if(t.sprite&&i&&!a&&(this.ghostKey=``),!a&&i){let e=i.get(this.itemKey(t),e=>this.drawItem(e,t),[t.x,t.y]);i.flush(),e&&(a=this.itemSprite(t,e))}if(!a){let e=new L;this.drawItem(e,t),a=e}a.tint=n===`bad`?16743018:n===`doorway`?16761962:16777215,a.alpha=n===`ok`?.85:.75,this.ghostLayer.addChild(a)}static thumbs(t,n){let r=new e({id:t?`u:thumbs`:`b:thumbs`,settlement:0,building:0,name:null,function:t?`dungeon`:`house`,origin:[0,0],axis:[1,0],across:[0,1],nx:1,ny:1,levels:[{z:-1,name:``,elevation_ft:0,cells:[0],rooms:[{kind:` `,squares:1,raise_ft:0,center:[.5,.5]}],walls:[],doors:[],windows:[],furniture:[],roof:!1,has_stairs:!1,natural:!1}],entry_level:0,stairs:[0,0,0,0]},0,!1,!0),i=e.renderer?Tn.for(e.renderer):null,a=[];for(let{kind:e,w:t,h:s,key:c}of n){let n={kind:e,name:e,x:0,y:0,w:t,h:s,cover:0,blocks_move:!1,height_ft:3,back:2},l=new k,u=i?.get(r.itemKey(n),e=>r.drawItem(e,n));if(u){let e=new o(u.texture);e.position.set(u.x,u.y),e.scale.set(1/64),l.addChild(e)}else{let e=new L;r.drawItem(e,n),l.addChild(e)}a.push({key:c??e,node:l})}return i?.flush(),r.destroy(),a}static sheet(t,n){let r=e.renderer;return r?yn(r,`${t?`u`:`b`}:${n.map(e=>`${e.kind}:${e.w}x${e.h}`).join(`|`)}`,()=>_n(r,e.thumbs(t,n))):null}itemName(e){return e.sprite&&this.interior.sprites?.[e.sprite-1]?.name||e.name}pictureOf(e){let t=this.interior.sprites?.[(e.sprite??0)-1]?.asset;if(!t)return null;let n=cn(t);if(!n){let e=on(n=>{n===t&&(e(),this.dead||this.draw())});return null}let r=ua(e)?e.back:0,[i,a]=r%2?[n.height,n.width]:[n.width,n.height],s=new o(n),c=Math.min(e.w/Math.max(1,i),e.h/Math.max(1,a));return s.anchor.set(.5),s.scale.set(c),s.rotation=r*Math.PI/2,s.position.set(e.x+e.w/2,e.y+e.h/2),s}sharedKind(e){return pa(e,this.underground)}itemSprite(e,t){let n=new o(t.texture);n.scale.set(1/64);let r=this.wallAnchor(e);return r?(n.pivot.set((e.w/2-t.x)*64,-t.y*64),n.position.set(r.x,r.y),n.rotation=r.angle):n.position.set(e.x+t.x,e.y+t.y),n}wallAnchor(t){if(!hs(t)||!this.underground||!e.renderer||ua(t))return null;let n=this.interior.levels[this.level];if(n.paths?.length)return this.lineAnchor(t,n);if(t.kind===`niche`||this.tile||xi.has(this.interior.function))return null;let r=this.roughAnchors(n),i=this.anchors.get(t);return i===void 0&&this.anchors.set(t,i=this.roughAnchor(t,n,r)),i}lineAnchor(e,t){let n=this.anchors.get(e);if(n!==void 0)return n;let{nx:r,ny:i}=this.interior,a=e.x<r&&e.y<i?t.cells[e.y*r+e.x]:-1,o=null;if(a>=0&&t.rooms[a].kind===`sewer tunnel`){let n=Yo.get(t);n||Yo.set(t,n=Ti(t,r,i));let a=Pi(t,r,i,n,e.x+e.w/2,e.y+e.h/2);a&&(o=this.turnedTo(a))}return this.anchors.set(e,o),o}turnedTo({x:e,y:t,dx:n,dy:r}){let i=Math.atan2(n,-r),a=Math.round(i/(Math.PI/8)),[o,s]=[Math.cos(a*Math.PI/8),Math.sin(a*Math.PI/8)],[c,l]=this.light;return{x:e,y:t,angle:i,step:(a%16+16)%16,light:[c*o+l*s,-c*s+l*o]}}roughAnchors(e){let t=this.rough.get(this.level);if(t&&t.n===e.furniture.length)return t;let n=this.interior,r=this.fields.get(this.level);r||this.fields.set(this.level,r=Ui(n,this.level));let i=e=>hs(e)&&e.kind!==`niche`&&!ua(e),a={n:e.furniture.length,dist:Xi(r,n.nx,n.ny,Si(n.function)),taken:e.furniture.filter(e=>hs(e)&&!i(e)).map(e=>[e.x+e.w/2,e.y+e.h/2]),solid:e.furniture.filter(e=>!hs(e)&&!sa.has(e.kind)&&bi[e.kind]===void 0),doors:e.doors.map(e=>[(e.a[0]+e.b[0])/2,(e.a[1]+e.b[1])/2])};this.rough.set(this.level,a);for(let t of e.furniture){if(!i(t))continue;let n=this.roughAnchor(t,e,a);this.anchors.set(t,n),a.taken.push(n?[n.x,n.y]:[t.x+t.w/2,t.y+t.h/2])}return a}roughAnchor(e,t,{dist:n,taken:r,solid:i,doors:a}){let{nx:o,ny:s}=this.interior,c=(e,t)=>{let[r,i]=[Math.floor(e),Math.floor(t)];return r>=0&&i>=0&&r<o&&i<s&&n.shaped[i*o+r]!==0},[l,u]=[e.x+e.w/2,e.y+e.h/2];if(c(l,u))return null;let d=(e,t,n)=>t>=e.x&&n>=e.y&&t<=e.x+e.w&&n<=e.y+e.h,f=ta(n,l,u,Go,Ko,(e,t,n,o)=>{if(c(e,t))return 2;let[s,l]=[e-n*.4,t-o*.4];return r.some(([n,r])=>Math.hypot(n-e,r-t)<qo)||a.some(([n,r])=>Math.hypot(n-e,r-t)<Jo)||i.some(n=>d(n,e,t)||d(n,s,l))?1:0});return f&&this.turnedTo(f)}propWall(e){return this.underground?this.wallSide(e):this.backSide(e)}lookOf(e){return e.variant===void 0?Aa.has(e.kind)&&!this.underground?ne(this.interior.id):ka(e.x,e.y,F(e.kind)):e.variant}columnTones(){return j().columnTones(Wn(this.interior.function,this.interior.theme).stone)}hallTone(e){if(this.underground||!re.has(e.kind))return;let t=this.interior,n=t.levels[this.level],[r,i]=[Math.floor(e.x+e.w/2),Math.floor(e.y+e.h/2)],a=n&&r>=0&&i>=0&&r<t.nx&&i<t.ny?n.cells[i*t.nx+r]:-1,o=a>=0?n.rooms[a]:void 0;return{floor:o?ja(o.kind,n.z,n.natural,o.raise_ft):void 0,house:ne(t.id)}}itemKey(e){if(e.kind===`link`)return`link:${e.variant??0}:${+!!this.linkUp(e)}:${this.light.map(e=>Math.round(e*100)).join(`,`)}`;if(this.isWay(e))return`way:${this.underground?`u`:`b`}:${e.kind}:${e.w}x${e.h}:${this.light.map(e=>Math.round(e*100)).join(`,`)}:${this.lookOf(e)}:q${this.wayTurn()}:${this.wayScale(e)}`;let t=`${e.kind}:${e.w}x${e.h}`,n=this.light.map(e=>Math.round(e*100)).join(`,`),r=this.sharedKind(e.kind);if(r){let i={...e,kind:r},a=te.has(r)?this.backSide(i).join(`,`):``,o=this.ringFit(e),s=o?`:y${[o.c[0]-e.x,o.c[1]-e.y,o.r].map(e=>e.toFixed(2)).join(`,`)}`:``,c=this.underground&&e.kind===`pillar`?`:s${this.columnTones().join(`,`)}`:``,l=this.hallTone(e),u=l?`:h${l.floor??``},${l.house}`:``;return`${this.underground?`u`:`b`}:${t}:${n}:${P.has(r)?this.lookOf(e):0}:${a}${s}${c}${u}`}let i=this.wallAnchor(e),a=i?`t${i.step}`:hs(e)?this.propWall(e).join(`,`):aa.has(e.kind)?this.backWall(e).join(`,`):``,o=ma.has(e.kind)||M.has(e.kind)||e.kind===`key`?this.lookOf(e):0,s=e.kind===`rail`||e.kind===`ore_cart`?`:r${this.railLinks(e)}`:``,c=e.kind===`niche`&&!i?`:k${this.rockBehind(e)}`:``,l=ca.has(e.kind)?this.runOf(e):null;return`u:${t}:${n}:${a}:${o}${s}${c}${l?`:d${l.dir.map(e=>Math.round(e*16)).join(`,`)}`+(e.kind===`grille`?`:${(l.at[0]-e.x).toFixed(2)},${(l.at[1]-e.y).toFixed(2)}:${l.span.join(`,`)}`:``):``}`}runDir(e){return this.runOf(e).dir}runOf(e){let t=this.runs.get(e);if(t)return t;let n=this.interior.levels[this.level].paths??[],[r,i]=[e.x+.5,e.y+.5],a=[1,0],o=[r,i],s=1/0;for(let[e,t,c,l]of n){let[n,u]=[c-e,l-t],d=Math.max(n*n+u*u,1e-9),f=Math.max(0,Math.min(1,((r-e)*n+(i-t)*u)/d)),p=Math.hypot(r-e-f*n,i-t-f*u);if(p<s){s=p;let r=(n*.958+u*.287<0?-1:1)/Math.sqrt(d);a=[n*r,u*r],o=[e+f*n,t+f*u]}}let[c,l]=[Math.round(a[0]*16)/16,Math.round(a[1]*16)/16],u=Math.hypot(c,l)||1,d=[c/u,l/u];o=[Math.round(o[0]*20)/20,Math.round(o[1]*20)/20];let f=[.6,.6];if(e.kind===`grille`&&n.length){let e=this.fields.get(this.level);e||this.fields.set(this.level,e=Ui(this.interior,this.level));let t=e,n=(e,n)=>{let r=Math.max(0,Math.min(t.w-1,Math.floor((e+t.pad)*4))),i=Math.max(0,Math.min(t.h-1,Math.floor((n+t.pad)*4)));return t.data[(i*t.w+r)*4+1]>=128},r=e=>{let t=0;for(;t<2.5&&n(o[0]-d[1]*e*(t+.05),o[1]+d[0]*e*(t+.05));)t+=.05;return Math.max(.3,Math.round(t*10)/10)};f=[r(-1),r(1)]}let p={dir:d,at:o,span:f};return this.runs.set(e,p),p}railLinks(e){if(e.kind!==`rail`&&e.kind!==`ore_cart`)return 0;let{nx:t,ny:n}=this.interior,r=this.interior.levels[this.level],i=r?.furniture.includes(e)?r.furniture:this.interior.levels.find(t=>t.furniture.includes(e))?.furniture??[],a=Do.get(i);if(!a||a.n!==i.length){let e=new Map;for(let n of i)(n.kind===`rail`||n.kind===`ore_cart`)&&n.w===1&&n.h===1&&e.set(n.y*t+n.x,n.kind);a={n:i.length,at:e},Do.set(i,a)}let o=a.at,s=(e,r)=>e<0||r<0||e>=t||r>=n?void 0:o.get(r*t+e),c=[[0,-1],[1,0],[0,1],[-1,0]],l=(e,t)=>c.reduce((n,[r,i],a)=>s(e+r,t+i)===`rail`?n|1<<a:n,0),u=e=>!!(e&e-1);if(e.kind===`rail`){let t=l(e.x,e.y);return u(t)?t:c.reduce((t,[n,r],i)=>s(e.x+n,e.y+r)===`ore_cart`?t|1<<i:t,t)}return c.reduce((t,[n,r],i)=>s(e.x+n,e.y+r)===`rail`&&!u(l(e.x+n,e.y+r))?t|1<<i:t,0)}rockBehind(e){let[t,n]=this.wallSide(e);if(!t&&!n)return 0;let r=this.interior.levels[this.level],{nx:i,ny:a}=this.interior,o=0;for(;o<2;o++){let[s,c]=[e.x+t*(o+1),e.y+n*(o+1)];if(s>=0&&c>=0&&s<i&&c<a&&r.cells[c*i+s]>=0)break}return o}wallSide(e){let t=ua(e);if(t)return t;let n=this.interior.levels[this.level],{nx:r,ny:i}=this.interior;for(let[t,a]of[[0,-1],[-1,0],[1,0],[0,1]]){let[o,s]=[e.x+t,e.y+a];if(o<0||s<0||o>=r||s>=i||n.cells[s*r+o]<0)return[t,a]}return[0,0]}backSide(e){let t=ua(e);if(t)return t;let n=this.interior.levels[this.level],[r,i]=[e.x+e.w/2,e.y+e.h/2];if(e.kind===`booth_seat`){let t=n.furniture.find(t=>t.kind===`booth_table`&&Math.abs(t.x+t.w/2-r)+Math.abs(t.y+t.h/2-i)<=(t.w+e.w)/2+.01);if(t){let[e,n]=[t.x+t.w/2-r,t.y+t.h/2-i];return Math.abs(e)>Math.abs(n)?[-Math.sign(e),0]:[0,-Math.sign(n)]}let a=n.furniture.find(t=>t.kind===`booth_table`&&Math.abs(t.x+t.w/2-r)<=(t.w+e.w)/2+.01&&Math.abs(t.y+t.h/2-i)<=(t.h+e.h)/2+.01);if(a)return[-Math.sign(a.x+a.w/2-r),-Math.sign(a.y+a.h/2-i)]}if(e.kind===`pew`){let t=n.rooms[n.cells[e.y*this.interior.nx+e.x]],[a,o]=t?t.center:[r,i],s=null;for(let e of n.furniture)e.kind===`altar`&&(!s||Math.hypot(e.x-a,e.y-o)<Math.hypot(s.x-a,s.y-o))&&(s=e);let[c,l]=s?[s.x+s.w/2-a,s.y+s.h/2-o]:[0,0];return e.w>=e.h?[0,l>.5?-1:1]:[c>.5?-1:1,0]}return this.backWall(e,e.kind===`bed`||e.kind===`stable_stall`)}backWall(e,t=!1){let n=ua(e);if(n)return n;let r=this.interior.levels[this.level],{nx:i,ny:a}=this.interior,o=t?e.h>e.w:e.w>e.h,s=t?e.w>e.h:e.h>e.w,c=o?[[0,-1],[0,1]]:s?[[-1,0],[1,0]]:[[0,-1],[-1,0],[1,0],[0,1]];for(let[t,n]of c){let o=t!==0,s=t<0?e.x:t>0?e.x+e.w:n<0?e.y:e.y+e.h,[c,l]=o?[e.y,e.y+e.h]:[e.x,e.x+e.w],u=r.walls.some(e=>{if(o?e.a[0]!==s||e.b[0]!==s:e.a[1]!==s||e.b[1]!==s)return!1;let[t,n]=o?[e.a[1],e.b[1]]:[e.a[0],e.b[0]];return Math.min(Math.max(t,n),l)-Math.max(Math.min(t,n),c)>.5}),d=!1;for(let s=c;s<l&&!d;s++){let[c,l]=o?[t<0?e.x-1:e.x+e.w,s]:[s,n<0?e.y-1:e.y+e.h];d=c<0||l<0||c>=i||l>=a||r.cells[l*i+c]<0}if(u||d)return[t,n]}return c[0]}drawTerrain(e,t){let{x:n,y:r,w:i,h:a,kind:o}=t;switch(o){case`water_shallow`:e.rect(n,r,i,a).fill({color:7321776,alpha:.55});for(let t=0;t<a;t++)for(let a=0;a<i;a++){let[i,o]=[n+a+.2+Y(n+a,r+t,1)*.5,r+t+.25+Y(n+a,r+t,2)*.5];e.moveTo(i,o).lineTo(i+.25,o)}e.stroke({width:.03,color:15005426,alpha:.6});break;case`water_deep`:e.rect(n,r,i,a).fill({color:1788536,alpha:.92});for(let t=0;t<a;t++)for(let a=0;a<i;a++){let[i,o]=[n+a+.2+Y(n+a,r+t,3)*.4,r+t+.3+Y(n+a,r+t,4)*.4];e.moveTo(i,o).lineTo(i+.3,o)}e.stroke({width:.03,color:5212856,alpha:.5});break;case`chasm`:e.rect(n,r,i,a).fill(394501),e.rect(n+.04,r+.04,i-.08,a-.08).stroke({width:.08,color:6972248});break;case`rubble_slope`:e.rect(n,r,i,a).fill({color:9078140,alpha:.38});for(let t=0;t<a;t++)for(let a=0;a<i;a++)for(let i=0;i<4;i++){let[o,s]=[n+a+.1+Y(n+a,r+t,10+i)*.8,r+t+.1+Y(n+a,r+t,20+i)*.8];e.circle(o,s,.04+Y(n+a,r+t,30+i)*.05).fill(i%2?6183507:11841445)}break;case`rope_bridge`:{let t=i>=a,[o,s]=t?[i,a]:[a,i],c=(e,i)=>t?[n+e,r+i]:[n+i,r+e],l=(e,t,n,r,i)=>[...c(e+i[0],t),...c(n+i[1],t),...c(n+i[2],r),...c(e+i[3],r)],[u,d]=[.1,s-.1],f=[[9069112,11569754],[8215100,11043418],[9660734,12358242],[8414794,11046250]];for(let t=0;t<Math.round(o*4);t++){let i=t/4+.02,a=(t+1)/4-.02,o=e=>(Y(n*7+t,r*13+t,e)-.5)*.02,c=[o(1),o(2),o(3),o(4)],[u,d]=f[Math.floor(Y(n+t,r-t,5)*f.length)],[p,m]=[.04+o(6),s-.04+o(7)];e.poly(l(i,p,a,m,c)).fill(d),e.poly(l(i+(a-i)*.3,p,a,m,c)).fill(u),e.poly(l(a-(a-i)*.16,p,a,m,c)).fill(6176804),e.poly(l(i,p,a,m,c)).stroke({width:.016,color:I,join:`round`})}let p=[];for(let e of[.08,o-.08])for(let t of[u,d])p.push(c(e,t));for(let[t,n]of p)e.circle(t+.04,n+.05,.11).fill({color:I,alpha:.3});for(let t of[u,d])e.moveTo(...c(.08,t)).lineTo(...c(o-.08,t));e.stroke({width:.06,color:I,cap:`round`});for(let t of[u,d])e.moveTo(...c(.08,t)).lineTo(...c(o-.08,t));e.stroke({width:.03,color:13214826,cap:`round`});for(let t of[u,d])for(let n=.2;n<o-.15;n+=.14)e.moveTo(...c(n-.03,t-.02)).lineTo(...c(n+.03,t+.02));e.stroke({width:.014,color:8018478});for(let[t,n]of p)e.circle(t,n,.1).fill(6965802).stroke({width:.03,color:I}),e.circle(t-.02,n-.02,.06).fill(10122312),e.circle(t-.02,n-.02,.025).fill(6176804);for(let t=1;t<o;t++)e.moveTo(...c(t,.04)).lineTo(...c(t,s-.04));for(let t=1;t<s;t++)e.moveTo(...c(.12,t)).lineTo(...c(o-.12,t));e.stroke({width:.02,color:I,alpha:.3});break}case`stone_bridge`:{let t=i>=a,[o,s]=t?[i,a]:[a,i],c=(e,i)=>t?[n+e,r+i]:[n+i,r+e],l=(e,t,n,r)=>[...c(e,t),...c(n,t),...c(n,r),...c(e,r)],u=Math.min(.34,s*.3);for(let t of[0,1])for(let n=0;n<5;n++){let r=.1+n*.1,[i,a]=t?[s,s+r+.08]:[-r-.08,0];e.poly(l(.06+n*.03,i,o-.06-n*.03,a)).fill({color:0,alpha:.16})}let d=Math.max(1,Math.round((s-2*u)/.5)),f=(s-2*u)/d,p=[9407103,9736068,9012344,9999242];for(let t=0;t<d;t++){let i=t%2?.45:0;for(let a=-i;a<o;a+=.9){let[i,s]=[Math.max(0,a)+.015,Math.min(o,a+.9)-.015];if(s-i<.1)continue;let[c,d]=[u+t*f,u+(t+1)*f];e.poly(l(i,c,s,d)).fill(p[Math.floor(Y(n*5+Math.round(a*4),r*3+t,41)*p.length)]),e.poly(l(i+.03,c+.03,s-.03,c+.09)).fill({color:11578016,alpha:.5}),e.poly(l(i,c,s,d)).stroke({width:.03,color:I,alpha:.85,join:`round`})}}for(let t of[0,1]){let i=t?s-u:0;e.poly(l(0,i,o,i+u)).fill(3091496).stroke({width:.05,color:I,join:`round`});let[a,c]=[i+u*.2,i+u*.8];for(let i=0;i<o;i+=.5){let[s,u]=[i+.025,Math.min(o,i+.5)-.025];e.poly(l(s,a,u,c)).fill(Y(n+Math.round(i*2),r+t,43)<.5?5788491:6446420).stroke({width:.025,color:I,alpha:.9,join:`round`}),e.poly(l(s+.02,a+.02,u-.02,a+.07)).fill({color:9275259,alpha:.6})}}for(let t=1;t<o;t++)e.moveTo(...c(t,u)).lineTo(...c(t,s-u));for(let t=1;t<s;t++)e.moveTo(...c(0,t)).lineTo(...c(o,t));e.stroke({width:.02,color:I,alpha:.25});break}case`stepping_stone`:for(let t=0;t<a;t++)for(let a=0;a<i;a++){let i=(n+a)*31+(r+t)*17,[o,s]=[n+a+.5+(Y(n+a,r+t,5)-.5)*.12,r+t+.5+(Y(n+a,r+t,6)-.5)*.12],c=.3+Y(n+a,r+t,8)*.05;e.poly(Ca(o+.03,s+.04,c*1.22,i)).fill({color:1319978,alpha:.4}),e.poly(Ca(o,s,c*1.32,i+1,12)).stroke({width:.018,color:14216424,alpha:.35});let l=Ca(o,s,c,i);e.poly(l).fill(6117456).stroke({width:.035,color:I,join:`round`}),e.poly(Ca(o-.035,s-.04,c*.78,i)).fill(9406846),e.poly(Ca(o-.075,s-.085,c*.38,i+2,7)).fill({color:12104099,alpha:.9}),e.moveTo(o+c*.15,s-c*.1).lineTo(o+c*.35,s+c*.25).stroke({width:.015,color:4867647,cap:`round`})}for(let t=1;t<i;t++)e.moveTo(n+t,r).lineTo(n+t,r+a);for(let t=1;t<a;t++)e.moveTo(n,r+t).lineTo(n+i,r+t);(i>1||a>1)&&e.stroke({width:.02,color:I,alpha:.3})}if(o.startsWith(`water`)||o===`chasm`){for(let t=1;t<i;t++)e.moveTo(n+t,r).lineTo(n+t,r+a);for(let t=1;t<a;t++)e.moveTo(n,r+t).lineTo(n+i,r+t);e.stroke({width:.02,color:0,alpha:.18})}}ringFit(e){if(this.underground||!ee.has(e.kind))return;let t=si(this.interior,this.level);return t?{c:t.c,r:t.r-Ro/2}:void 0}drawItem(e,t){if(this.drawWay(e,t))return;let{x:n,y:r,w:i,h:a,kind:o}=t;if(va.has(o)||ya.has(o))return this.drawTerrain(e,t);if(o===`link`)return this.drawLink(e,t);if(o===`key`)return Sa(e,n+.5,r+.5,ga(this.lookOf(t)));if(o===`ballista`)return ie(e,n+i/2,r+a/2,this.lookOf(t));let s=za(o),c=.08;if(this.underground&&o===`pillar`)return j().stoneColumn(e,t,this.light,this.columnTones());let l=this.sharedKind(o);if(l){let n={...t,kind:l};if(j().drawFurniture(e,n,this.light,this.lookOf(t),te.has(l)?this.backSide(n):null,this.ringFit(t),this.hallTone(t)))return}let u=this.wallAnchor(t);if((this.underground||!l)&&j().drawUnderProp(e,t,u?.light??this.light,this.lookOf(t),u?[0,-1]:hs(t)?this.propWall(t):aa.has(o)?this.backWall(t):ca.has(o)?this.runDir(t):[0,0],this.railLinks(t),!!u,o===`niche`&&!u?this.rockBehind(t):2,o===`grille`?this.runOf(t):void 0))return;if(o===`sprite`){e.rect(n+.1,r+.1,i-.2,a-.2).fill({color:7888966,alpha:.5}).stroke({width:.05,color:I});return}if(this.drawUnderItem(e,t))return;if(o===`link_down`){e.rect(n+.06,r+.06,.88,.88).fill(1972758).stroke({width:.06,color:I});for(let t=0;t<4;t++)e.rect(n+.1+t*.2,r+.1,.16,.8).fill(7300955-t*789516);e.moveTo(n+.5,r+.25).lineTo(n+.5,r+.75).moveTo(n+.35,r+.6).lineTo(n+.5,r+.75).lineTo(n+.65,r+.6).stroke({width:.08,color:15918792});return}if(o===`table`&&i===1&&a===1){e.circle(n+.5,r+.5,.36).fill(9068600).stroke({width:.06,color:I}),e.circle(n+.5,r+.5,.24).stroke({width:.03,color:I,alpha:.4});return}if(o===`spiral_stair`){let[t,i]=[n+.5,r+.5];e.circle(t,i,.45).fill(8022616).stroke({width:.06,color:I});for(let n=0;n<8;n++){let r=n/8*Math.PI*2;e.moveTo(t,i).lineTo(t+Math.cos(r)*.45,i+Math.sin(r)*.45)}e.stroke({width:.03,color:I,alpha:.7}),e.circle(t,i,.08).fill(I);return}if(o===`bucket`){e.circle(n+.5,r+.5,.18).fill(6179382).stroke({width:.04,color:I});return}if(o===`rack`){e.rect(n+.08,r+.08,i-.16,a-.16).fill(6964264).stroke({width:.06,color:I}),e.moveTo(n+.25,r+a/2).lineTo(n+i-.25,r+a/2).stroke({width:.05,color:4146248});return}if(o===`chair`){e.circle(n+.5,r+.5,.2).fill(7227948).stroke({width:.05,color:I});return}if(o===`booth_seat`){e.roundRect(n+.1,r+.1,.8,.8,.12).fill(8010542).stroke({width:.05,color:I}),e.roundRect(n+.22,r+.22,.56,.56,.08).fill(9390650);return}if(o===`booth_table`){e.rect(n+.08,r+.08,.84,.84).fill(6964264).stroke({width:.06,color:I}),e.rect(n+.16,r+.16,.68,.68).fill(9068600);return}let[d,f,p,m]=[n+c,r+c,n+i-c,r+a-c];if([`barrel`,`statue`,`pillar`,`cauldron`,`anvil`,`vat`].includes(o)){let t=Math.min(i,a)/2-c;e.circle(n+i/2,r+a/2,t).fill(s).stroke({width:.06,color:I}),o===`barrel`&&e.circle(n+i/2,r+a/2,t*.6).stroke({width:.04,color:I,alpha:.6}),o===`vat`&&e.circle(n+i/2,r+a/2,t*.8).fill(10119722).stroke({width:.05,color:I,alpha:.6});return}if(o===`rug`){e.rect(d,f,p-d,m-f).fill({color:s,alpha:.85}).stroke({width:.06,color:14267242}),e.rect(d+.2,f+.2,p-d-.4,m-f-.4).stroke({width:.03,color:14267242,alpha:.8});return}e.rect(d,f,p-d,m-f).fill(s).stroke({width:.06,color:I});let h=i>=a;switch(o){case`bed`:case`cot`:{let[t,n,r,i]=h?[d+.05,f+.05,.35,m-f-.1]:[d+.05,f+.05,p-d-.1,.35];e.rect(t,n,r,i).fill(15261900);let[a,s]=h?[d+.5,f]:[d,f+.5];e.rect(a,s,p-a,m-s).fill(o===`bed`?7045018:9077360);break}case`crate`:e.moveTo(d,f).lineTo(p,m).moveTo(p,f).lineTo(d,m).stroke({width:.05,color:I,alpha:.6});break;case`shelf`:case`bookcase`:{let t=Math.max(i,a)*3;for(let n=1;n<t;n++){let r=n/t;h?e.moveTo(d+r*(p-d),f).lineTo(d+r*(p-d),m):e.moveTo(d,f+r*(m-f)).lineTo(p,f+r*(m-f))}e.stroke({width:.05,color:o===`bookcase`?11553338:9071173});break}case`hearth`:case`forge`:case`oven`:e.rect((d+p)/2-.25,(f+m)/2-.2,.5,.4).fill(14710826);break;case`trapdoor`:e.moveTo(d,(f+m)/2).lineTo(p,(f+m)/2).stroke({width:.05,color:I});break;case`cage`:for(let t=1;t<i*3;t++)e.moveTo(d+t/(i*3)*(p-d),f).lineTo(d+t/(i*3)*(p-d),m);e.stroke({width:.04,color:10131086});break;case`table`:case`long_table`:case`desk`:case`display`:e.rect(d+.1,f+.1,p-d-.2,m-f-.2).fill(9068600);break;case`altar`:e.rect(d+.15,f+.15,p-d-.3,m-f-.3).fill(14208957);break;case`bath`:e.rect(d+.15,f+.15,p-d-.3,m-f-.3).fill(5212840)}}drawUnderItem(e,t){if(!this.underground)return!1;let{x:n,y:r,w:i,h:a,kind:o}=t,[s,c]=[n+i/2,r+a/2],[l,u]=this.light,[d,f]=[-l*.14,-u*.14],p=(e,t)=>{let n=n=>Math.min(255,Math.max(0,Math.round((e>>n&255)*t)));return n(16)<<16|n(8)<<8|n(0)},m=(t,n,r,i=1)=>e.ellipse(t+d*i,n+f*i,r*1.08,r*.96).fill({color:0,alpha:.32}),h=(t,n,r,i,a=1)=>{a>0&&m(t,n,r,a),e.circle(t,n,r).fill(p(i,.72)),e.circle(t+l*r*.16,n+u*r*.16,r*.84).fill(i),e.circle(t+l*r*.4,n+u*r*.4,r*.36).fill({color:p(i,1.35),alpha:.75}),e.circle(t,n,r).stroke({width:.025,color:I})},g=(t,n,r,i,a,o=1)=>{o>0&&e.rect(t+d*o*1.4,n+f*o*1.4,r,i).fill({color:0,alpha:.32}),e.rect(t,n,r,i).fill(a);let s=Math.min(r,i)*.16;e.rect(l<0?t:t+r-s,n,s,i).fill({color:p(a,1.3),alpha:.6}),e.rect(t,u<0?n:n+i-s,r,s).fill({color:p(a,1.3),alpha:.6}),e.rect(l<0?t+r-s:t,n,s,i).fill({color:p(a,.65),alpha:.6}),e.rect(t,u<0?n+i-s:n,r,s).fill({color:p(a,.65),alpha:.6}),e.rect(t,n,r,i).stroke({width:.025,color:I})};switch(o){case`sewage`:case`lava`:return!0;case`trapdoor`:return g(n+.12,r+.12,.76,.76,7227948,0),e.moveTo(n+.12,c).lineTo(n+.88,c).stroke({width:.025,color:I}),e.circle(s,c+.2,.07).stroke({width:.03,color:10265519}),!0;case`winch`:return g(n+.1,r+.2,.8,.6,7227948,1.4),e.ellipse(s,c,.18,.28).fill(4867136).stroke({width:.025,color:I}),!0;case`cot`:{let t=a>=i;return m(s,c,Math.max(i,a)*.32,.6),e.roundRect(n+.15,r+.15,i-.3,a-.3,.15).fill(o===`cot`?8215100:7036229).stroke({width:.025,color:I}),e.roundRect(n+.2,r+.2,t?i-.4:.35,t?.35:a-.4,.1).fill(14208957),!0}case`chest`:return g(n+.16,r+.24,.68,.52,8017200,1),e.rect(n+.16,c-.04,.68,.08).fill(4146248),e.rect(s-.05,c-.06,.1,.12).fill(14267242),!0;case`sarcophagus`:return g(n+.08,r+.08,i-.16,a-.16,12104358,1.4),h(a>i?s:n+.3,a>i?r+.3:c,.11,13617338,0),e.roundRect(a>i?s-.14:n+.45,a>i?r+.45:c-.14,a>i?.28:i-.65,a>i?a-.65:.28,.08).fill({color:13617338,alpha:.85}),!0;case`statue`:return g(n+.1,r+.1,i-.2,a-.2,9078138,1),h(s,c,.24,12104358,2.2),!0;case`pillar`:return h(s,c,Math.min(i,a)*.42,11051670,2.6),!0;case`bookshelf`:{g(n+.1,r+.1,i-.2,a-.2,6176808,2);let t=a>i;for(let o=0;o<6;o++){let s=(o+.5)/6,c=[8330525,1981023,4153130,8017200][o%4];t?e.rect(n+.2,r+.15+s*(a-.4),i-.4,(a-.4)/6-.03).fill(c):e.rect(n+.15+s*(i-.4),r+.2,(i-.4)/6-.03,a-.4).fill(c)}return!0}case`rug`:return e.rect(n+.1,r+.1,i-.2,a-.2).fill({color:7023146,alpha:.75}).stroke({width:.05,color:11569738,alpha:.7}),e.rect(n+.3,r+.3,i-.6,a-.6).stroke({width:.03,color:11569738,alpha:.5}),!0;case`table`:return g(n+.1,r+.1,i-.2,a-.2,8017200,1.2),!0;case`crate`:return g(n+.12,r+.12,.76,.76,10123854,1.2),e.moveTo(n+.14,r+.14).lineTo(n+.86,r+.86).moveTo(n+.86,r+.14).lineTo(n+.14,r+.86).stroke({width:.04,color:6176808,alpha:.7}),!0;case`barrel`:return h(s,c,.36,8017200,1.2),e.circle(s,c,.24).stroke({width:.035,color:4146248,alpha:.8}),!0;case`weapon_rack`:g(n+.15,r+.3,.7,.4,6176808,1.6);for(let t of[.3,.5,.7])e.moveTo(n+t,r+.18).lineTo(n+t,r+.82);return e.stroke({width:.035,color:10265519}),!0;case`cage`:m(s,c,Math.min(i,a)*.45,1.6),e.rect(n+.1,r+.1,i-.2,a-.2).fill({color:1972758,alpha:.35}).stroke({width:.06,color:5591629});for(let t=1;t<i*3;t++)e.moveTo(n+.1+t/(i*3)*(i-.2),r+.1).lineTo(n+.1+t/(i*3)*(i-.2),r+a-.1);return e.stroke({width:.035,color:9078398}),!0;case`rack`:return g(n+.15,r+.1,i-.3,a-.2,7227948,1),e.circle(s,r+.25,.08).circle(s,r+a-.25,.08).fill(4146248),!0;case`altar`:return g(n+.08,r+.12,i-.16,a-.24,12893358,1.6),e.rect(s-.2,c-.08,.4,.16).fill({color:8330525,alpha:.7}),!0;default:return!1}}levelInfo(){return this.interior.levels.map((e,t)=>({name:this.levelName(t),z:e.z,...this.levelWay(e)}))}static siteName(t){return e.names[t]??e.ways[t]}wayItems=null;isWay(e){return this.wayScale(e)>0}wayScale(e){if(!this.wayItems){this.wayItems=new Map;let{nx:e,ny:t}=this.interior,n=this.underground?`b:`:`u:`;for(let r of this.interior.levels)for(let i of r.links??[]){if(!i.to.startsWith(n)||i.far)continue;let a=r.furniture.find(e=>e.x===i.x&&e.y===i.y&&e.w===1&&e.h===1);if(!a)continue;let o=r.cells[a.y*e+a.x],s=!0;for(let n=a.y-1;n<=a.y+1;n++)for(let i=a.x-1;i<=a.x+1;i++)s&&=i>=0&&n>=0&&i<e&&n<t&&r.cells[n*e+i]===o;this.wayItems.set(a,s?os:ss)}}return this.wayItems.get(e)??0}linkText(t){let n=t.far,r=t.to===this.interior.id?this.levelName(n.level):e.names[t.to]??n.name;return`${$o(n.label||n.way)} to ${r}`}linkUp(e){let t=this.interior.levels.findIndex(t=>t.furniture.includes(e)),n=this.interior.levels[t]?.links?.find(t=>t.far&&t.x===e.x&&t.y===e.y);return n?.far?n.to.startsWith(`b:`)||n.to===this.interior.id&&n.far.level>t:!1}drawLink(e,t){let n=ye[t.variant??0]??`stairs`,[r,i]=[t.x+.5,t.y+.5],a={...t,w:1,h:1};n===`ladder`?j().drawUnderProp(e,{...a,kind:`ladder`},this.light,0,[0,-1]):n===`passage`?j().drawUnderProp(e,{...a,kind:`tunnel`},this.light,0,[0,-1]):n===`trapdoor`?j().drawFurniture(e,{...a,kind:`trapdoor`},this.light,0):n===`rope`?(e.circle(r,i,.36).fill(1972758).stroke({width:.06,color:I}),e.circle(r+.18,i-.18,.17).fill(11831890).stroke({width:.05,color:I}),e.circle(r+.18,i-.18,.09).stroke({width:.04,color:8018482}),e.moveTo(r+.06,i-.1).quadraticCurveTo(r-.05,i,r-.02,i+.2).stroke({width:.07,color:11831890,cap:`round`})):n===`portal`?(e.circle(r,i,.42).fill({color:7163844,alpha:.3}).stroke({width:.06,color:I}),e.circle(r,i,.31).stroke({width:.08,color:12165887}),e.circle(r,i,.15).fill({color:15656703,alpha:.85})):j().drawUnderProp(e,{...a,kind:this.linkUp(t)?`up`:`down`},this.light,0,[0,-1])}wayLink(e,t){return e.links?.find(e=>e.x===t.x&&e.y===t.y)}wayNear(e,t,n){return e.furniture.find(e=>Math.abs(t-e.x-.5)<this.wayScale(e)/2&&Math.abs(n-e.y-.5)<this.wayScale(e)/2)}drawingWay=!1;drawWay(e,t){if(this.drawingWay||!this.isWay(t))return!1;let[n,r]=[t.x+.5,t.y+.5];this.drawingWay=!0;let[i,a]=[this.wayTurn(),this.wayScale(t)],[o,s]=[[1,0],[0,1],[-1,0],[0,-1]][i],[c,l,u,d]=[a*o,a*s,-a*s,a*o];e.save().setTransform(c,l,u,d,n-(c*n+u*r),r-(l*n+d*r));try{t.kind===`link_down`&&!this.underground?j().drawUnderProp(e,{...t,kind:`down`},this.light,this.lookOf(t),[0,-1]):t.kind===`exit`&&this.underground?j().drawUnderProp(e,{...t,kind:`up`},this.light,this.lookOf(t),[0,-1]):this.drawItem(e,t),this.wayArrow(e,t)}finally{e.restore(),this.drawingWay=!1}return!0}wayArrow(e,t){let n=t.kind===`link_down`||t.kind===`down`;if(!n&&t.kind!==`exit`&&t.kind!==`up`)return;let{x:r,y:i}=t,[a,o,s,c]=n?[.26,.66,.54,.68]:[.72,.3,.42,.28];for(let[t,n]of[[.096,I],[.06,cs]])e.moveTo(r+.5,i+a).lineTo(r+.5,i+o).moveTo(r+.38,i+s).lineTo(r+.5,i+c).lineTo(r+.62,i+s),e.stroke({width:t,color:n,cap:`round`,join:`round`})}waySpots=[];wayMarks=[];wayLabels(t){this.waySpots=[],this.wayMarks=[];let n=new U({fontFamily:[`Palatino Linotype`,`Georgia`,`serif`],fontSize:12,fontWeight:`bold`,fill:`#fde68a`,stroke:{color:`#2a1f14`,width:3,join:`round`}}),r=(e,t)=>{let r=new Tt({text:e,style:n,anchor:.5,resolution:2});this.labels.addChild(r),this.waySpots.push({text:r,rect:t})};for(let n of t.furniture){if(!this.isWay(n))continue;let i=this.wayLink(t,n),a=i&&e.siteName(i.to),o=this.wayScale(n)/2;r(a?`${this.underground?`Up`:`Down`} to ${a}`:$o(n.name),[n.x+.5-o,n.y+.5-o,n.x+.5+o,n.y+.5+o])}let i=this.waySpots.length;for(let e of t.links??[])e.far&&r(this.linkText(e),[e.x,e.y,e.x+1,e.y+1]);for(let e of t.links??[])this.waySpots.some(t=>t.rect[0]<e.x+.5&&e.x+.5<t.rect[2]&&t.rect[1]<e.y+.5&&e.y+.5<t.rect[3])||this.wayMarks.push([e.x,e.y,e.x+1,e.y+1]);let[a,o,s,c]=this.interior.stairs;if(!t.has_stairs||this.underground)return;let l=this.interior.levels[this.level+1];i&&t.z<0&&l?.has_stairs?r(l.z===0?`Up to the ground floor`:`Up to ${this.levelName(this.level+1)}`,[a,o,a+s,o+c]):this.wayMarks.push([a,o,a+s,o+c])}placeWays(e,t){let[n,r]=[Math.cos(e.turn),Math.sin(e.turn)],i=(e,t)=>[e*n-t*r,e*r+t*n],a=(e,t)=>[e*n+t*r,-e*r+t*n],o=(e,t,n,r)=>[e-n,t-r,e+n,t+r],s=(e,t)=>e[0]<t[2]&&t[0]<e[2]&&e[1]<t[3]&&t[1]<e[3],c=(e,t)=>Math.hypot(Math.max(0,t[0]-e[2],e[0]-t[2]),Math.max(0,t[1]-e[3],e[1]-t[3])),l=t=>{let n=[[t[0],t[1]],[t[2],t[1]],[t[0],t[3]],[t[2],t[3]]].map(([t,n])=>i(...e.worldToScreen(...this.toWorld(t,n))));return[Math.min(...n.map(e=>e[0])),Math.min(...n.map(e=>e[1])),Math.max(...n.map(e=>e[0])),Math.max(...n.map(e=>e[1]))]},u=this.waySpots.map(e=>l(e.rect)),d=[...u,...this.wayMarks.map(l)],f=[];this.waySpots.forEach((n,r)=>{let l=n.text;if(l.rotation=-e.turn,l.visible=t>16,!l.visible)return;let p=u[r],m=d.filter((e,t)=>t!==r),[h,g,_]=[l.width/2,l.height/2,3],[v,y]=[(p[0]+p[2])/2,(p[1]+p[3])/2],b=[[v,p[3]+_+g],[v,p[1]-_-g],[p[2]+_+h,y],[p[0]-_-h,y]],x=b.map(([e,t],n)=>{let r=o(e,t,h,g),i=c([e,t,e,t],p),a=Math.min(1/0,...m.map(n=>c([e,t,e,t],n))),s=Math.min(1/0,...[...m,...f].map(e=>c(r,e)));return{x:e,y:t,side:n,lb:r,ok:a>i&&s>0,room:s,lead:a-i}}),S=x.filter(e=>e.ok),C=S.find(e=>e.room>=l.height)??S.sort((e,t)=>t.room-e.room)[0]??x.sort((e,t)=>t.lead-e.lead)[0];l.position.set(...a(C.x,C.y)),f.push(C.lb);let[w,T]=b[C.side^1];for(let e of this.labelSpots){let t=e.text;if(!t.visible)continue;let[n,r]=i(t.x,t.y);if(![p,C.lb].some(e=>s(e,o(n,r,t.width/2+4,t.height/2+2))))continue;let[c,l]=C.side<2?[w,T+(C.side===0?-1:1)*(t.height/2-g)]:[w+(C.side===2?-1:1)*(t.width/2-h),T];t.position.set(...a(c,l))}})}wayTurn(){let e=this.interior;return(Math.round(Math.atan2(-e.axis[1],e.across[1])/(Math.PI/2))%4+4)%4}levelWay(t){let n=this.underground?`b:`:`u:`,r=t.links?.find(t=>t.to.startsWith(n)&&e.siteName(t.to));return r?{way:`${this.underground?`up`:`down`} to ${e.siteName(r.to)}`}:{}}levelName(t){return e.names[`l:${this.interior.id}:${t}`]??this.interior.levels[t].name}roomNameAt(e,t){let n=this.roomAt(e,t);return n?this.roomName(this.level,Number(n.slice(n.lastIndexOf(`:`)+1))):void 0}roomName(t,n){return e.names[`r:${this.interior.id}:${t}:${n}`]??this.interior.levels[t].rooms[n].kind}};export{$t as A,H as B,en as C,qt as D,Ft as E,Zt as F,Ht as I,Dt as L,Jt as M,Yt as N,Gt as O,Qt as P,Tt as R,ln as S,Wt as T,ke as V,_n as _,ia as a,cn as b,pa as c,li as d,xr as f,yn as g,bn as h,aa as i,Xt as j,Rt as k,Ta as l,Tn as m,is as n,ma as o,Wn as p,Qo as r,ga as s,gs as t,Vi as u,gn as v,zt as w,on as x,sn as y,U as z};