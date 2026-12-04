const path = require("node:path");
const Module = require("node:module");
const {execFileSync} = require("node:child_process");
const ts = require("typescript");
function historicalService(baseline, service, className) {
  const root = path.resolve(__dirname,"../../..");
  const source = execFileSync("git",["-c","safe.directory="+root.replaceAll("\\","/"),"-C",root,"show",
    baseline+":apps/api/src/modules/"+service+".ts"],{encoding:"utf8"});
  const js = ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,
    experimentalDecorators:true,emitDecoratorMetadata:true}}).outputText;
  const filename = require.resolve("../dist/modules/"+service);
  const prior = new Module(filename,module);
  prior.filename=filename;
  prior.paths=Module._nodeModulePaths(path.dirname(filename));
  prior._compile(js,filename);
  return prior.exports[className];
}

module.exports={historicalService};
