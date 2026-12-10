export type WorkerActivity = {
  enabled:boolean;stopping:boolean;processing:boolean;scanning:boolean;
  processingCycles:number;scanCycles:number;processedEvents:number;processingFailures:number;scanFailures:number;
  lastProcessingAt:string|null;lastFailureAt:string|null;
};
const activeWorkers=new Set<()=>WorkerActivity>();
export const workerActivity=()=>[...activeWorkers].map(snapshot=>snapshot());
export function startWorkerLoop(tasks:{processBatch:()=>Promise<number>;scan:()=>Promise<void>},options:{enabled?:boolean;processIntervalMs?:number;scanIntervalMs?:number;log?:(phase:'processing'|'scan')=>void}={}){
 const state:WorkerActivity={enabled:options.enabled===true,stopping:false,processing:false,scanning:false,processingCycles:0,scanCycles:0,processedEvents:0,processingFailures:0,scanFailures:0,lastProcessingAt:null,lastFailureAt:null};
 let processWork:Promise<void>|undefined,scanWork:Promise<void>|undefined;
 const snapshot=()=>({...state});
 const launch=(phase:'processing'|'scan')=>{
  if(!state.enabled||state.stopping||(phase==='processing'?state.processing:state.scanning))return;
  if(phase==='processing'){state.processing=true;state.processingCycles++;}else{state.scanning=true;state.scanCycles++;}
  const work=Promise.resolve().then(async()=>{if(phase==='processing'){state.processedEvents+=await tasks.processBatch();state.lastProcessingAt=new Date().toISOString();}else await tasks.scan();}).catch(()=>{state.lastFailureAt=new Date().toISOString();if(phase==='processing')state.processingFailures++;else state.scanFailures++;options.log?.(phase);}).finally(()=>{if(phase==='processing')state.processing=false;else state.scanning=false;});
  if(phase==='processing')processWork=work;else scanWork=work;
 };
 let timer:ReturnType<typeof setInterval>|undefined,scanTimer:ReturnType<typeof setInterval>|undefined;
 if(state.enabled){activeWorkers.add(snapshot);launch('processing');launch('scan');timer=setInterval(()=>launch('processing'),options.processIntervalMs??15000);scanTimer=setInterval(()=>launch('scan'),options.scanIntervalMs??300000);timer.unref();scanTimer.unref();}
 const stop=async()=>{state.stopping=true;if(timer)clearInterval(timer);if(scanTimer)clearInterval(scanTimer);await Promise.all([processWork,scanWork]);activeWorkers.delete(snapshot);};
 return Object.assign(stop,{snapshot});
}
