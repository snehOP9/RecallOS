import {mkdirSync,copyFileSync} from "node:fs";
import {basename} from "node:path";
mkdirSync("public/read",{recursive:true});
for(const file of [
 "pdfjs-dist/build/pdf.mjs","pdfjs-dist/build/pdf.worker.mjs",
 "tesseract.js/dist/tesseract.min.js","tesseract.js/dist/worker.min.js",
 "tesseract.js/dist/tesseract.min.js.LICENSE.txt","tesseract.js/dist/worker.min.js.LICENSE.txt",
 "tesseract.js-core/tesseract-core-lstm.wasm.js","tesseract.js-core/tesseract-core-simd-lstm.wasm.js","tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js",
 "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz"
])copyFileSync("node_modules/"+file,"public/read/"+basename(file));
for(const lib of ["pdfjs-dist","tesseract.js","tesseract.js-core"])copyFileSync("node_modules/"+lib+"/LICENSE"+(lib==="tesseract.js"?".md":""),"public/read/"+lib+"-LICENSE.txt");