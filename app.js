const $ = (id) => document.getElementById(id);
const dialog = $("projectDialog");
let projects = [];

function showView(view) {
  const generator = view === "generator";
  $("generatorPanel").classList.toggle("hidden", !generator);
  document.querySelector(".content").classList.toggle("hidden", generator);
  const names = {studio:"Home studio",generator:"AI video generator",characters:"Character studio",storyboards:"Storyboards",projects:"My projects"};
  $("currentSection").textContent = names[view] || "Home studio";
  document.querySelectorAll(".nav-item").forEach(b => b.classList.toggle("active", b.dataset.view === view));
  if (!generator && view !== "studio") {
    const labels = {characters:"Character Studio",storyboards:"Storyboards",projects:"My Projects"};
    const heading = document.querySelector(".content .hero h1");
    heading.innerHTML = (labels[view] || "Home studio") + "<br><em>coming next.</em>";
    document.querySelector(".hero-sub").textContent = "This workspace is planned for the next build milestone. Your project data stays in this browser session for now.";
  }
  $("sidebar").classList.remove("open");
}
function openProjectDialog(){ $("projectTitle").value=""; dialog.showModal(); }
function renderProjects(){
  const list=$("projectList");
  if(!projects.length){list.innerHTML='<div class="empty-state"><span>▧</span><b>Your next film starts here</b><small>Create a project to see it in your workspace.</small></div>';return;}
  list.innerHTML=projects.map(p=>`<div class="project-row"><div><b>${escapeHtml(p.title)}</b><small>${escapeHtml(p.format)} · Created just now</small></div><span class="plan-pill">IN PROGRESS</span></div>`).join("");
}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function sleep(ms){return new Promise(resolve=>setTimeout(resolve,ms));}

$("newProjectBtn").addEventListener("click",openProjectDialog);
$("heroCreateBtn").addEventListener("click",openProjectDialog);
$("projectForm").addEventListener("submit",e=>{
  e.preventDefault();
  const title=$("projectTitle").value.trim();
  if(!title)return;
  projects.unshift({title,format:$("projectFormat").value});
  renderProjects();dialog.close();showView("studio");
});
document.querySelectorAll("[data-view]").forEach(b=>b.addEventListener("click",()=>showView(b.dataset.view)));
$("backHome").addEventListener("click",()=>showView("studio"));
$("menuBtn").addEventListener("click",()=>$("sidebar").classList.toggle("open"));

async function checkVideoUntilFinished(videoId, result) {
  for (let attempt = 0; attempt < 60; attempt++) {
    await sleep(10000);
    const response = await fetch(`/api/video-jobs/${encodeURIComponent(videoId)}`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not check video status.");
    const status = String(data.status || "processing").toLowerCase();

    if (["completed","succeeded","success","done"].includes(status)) {
      if (data.url) {
        result.innerHTML = '<b>Your video is ready.</b><br><a class="video-result-link" target="_blank" rel="noopener noreferrer">Open generated video</a>';
        const link = result.querySelector("a");
        link.href = data.url;
      } else {
        result.textContent = "The provider marked the video complete, but did not return a playable URL.";
      }
      return;
    }
    if (["failed","error","cancelled"].includes(status)) {
      throw new Error(data.error || "The video provider could not generate this scene.");
    }
    result.textContent = `Generating your video… Status: ${status}. SceneForge will keep checking.`;
  }
  result.textContent = "Your video is still processing. You can check again later; the request may still be running.";
}

$("generateBtn").addEventListener("click",async()=>{
  const prompt=$("scenePrompt").value.trim();
  const result=$("jobResult"); result.classList.remove("hidden");
  if(prompt.length<5){result.textContent="Add a scene description with at least a few words.";return;}
  $("generateBtn").disabled=true;$("generateBtn").textContent="Submitting…";
  try{
    const response=await fetch("/api/video-jobs",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({prompt,duration:$("duration").value,aspectRatio:$("aspect").value})});
    const data=await response.json();
    if(!response.ok) throw new Error(data.error || "Video request failed.");
    if(data.status === "demo" || data.provider === "mock") {
      result.textContent=data.note || "Demo request received. No real video was generated.";
      return;
    }
    if(data.videoId || data.id) {
      const videoId=data.videoId || data.id;
      result.textContent=data.note || "Request submitted. Checking progress…";
      await checkVideoUntilFinished(videoId,result);
    } else {
      result.textContent=data.note || `Request status: ${data.status || "submitted"}`;
    }
  }catch(err){result.textContent=err.message || "Could not reach the server. Check your connection and try again.";}
  finally{$("generateBtn").disabled=false;$("generateBtn").textContent="✦ Submit video request";}
});
renderProjects();
