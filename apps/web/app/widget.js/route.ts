import { widgetLauncherStyle } from "../widget/appearance";

const script = `(()=>{const s=document.currentScript;if(!s)return;const id=s.getAttribute("data-agent-id");if(!/^[0-9a-f-]{36}$/i.test(id||""))return;const base=new URL(s.src).origin;const root=document.createElement("div");root.style.cssText="position:fixed;right:20px;bottom:20px;z-index:2147483000;font-family:system-ui,sans-serif";const button=document.createElement("button");button.type="button";button.textContent="Chat with us";button.setAttribute("aria-label","Open business AI chat");button.setAttribute("aria-expanded","false");Object.assign(button.style,${JSON.stringify(widgetLauncherStyle)});const frame=document.createElement("iframe");frame.title="Business AI chat";frame.src=base+"/widget/"+encodeURIComponent(id);frame.referrerPolicy="origin";frame.style.cssText="display:none;width:min(380px,calc(100vw - 32px));height:min(600px,calc(100dvh - 100px));border:1px solid #ddd;border-radius:18px;background:#fff;box-shadow:0 20px 60px #0003;margin-bottom:12px";button.onclick=()=>{const open=frame.style.display==="none";frame.style.display=open?"block":"none";button.textContent=open?"Close chat":"Chat with us";button.setAttribute("aria-expanded",String(open));};root.append(frame,button);document.body.append(root);})();`;

export function GET() {
  return new Response(script, {
    headers: {
      "Content-Type": "text/javascript; charset=utf-8",
      "Cache-Control": "public, max-age=300",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
