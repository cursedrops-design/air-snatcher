import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const backend=readFileSync("functions/api/ai-assistant/[[route]].js","utf8");
const widget=readFileSync("ai-assistant-widget.js","utf8");
const backendStart=backend.indexOf("function sanitizePublishablePost(value){");
const backendEnd=backend.indexOf("\nfunction extractText(result){",backendStart);
assert.ok(backendStart>=0&&backendEnd>backendStart,"Backend publish sanitizer must exist");
const backendSanitize=new Function(backend.slice(backendStart,backendEnd)+";return sanitizePublishablePost")();

const frontStart=widget.indexOf("const sanitizePostText=value=>{");
const frontEnd=widget.indexOf("\n const postText=pack=>",frontStart);
assert.ok(frontStart>=0&&frontEnd>frontStart,"Frontend post sanitizer must exist");
const frontSanitize=new Function(widget.slice(frontStart,frontEnd)+";return sanitizePostText")();

const dirty="Here's a social media post for you:\n\n**Post:**\n\n**Caption:**\n\n**A smarter way to grow your creator brand.**\n\n**Body:**\nShare useful ideas consistently and build real trust with your audience.\n\n**Image:** A blurred image of a creator at a desk with a laptop.\n\n**CTA:**\nWhat will you create today?\n\n**Hashtags:** #CreatorGrowth #ContentStrategy\n\nA smarter way to grow your creator brand.\n\nShare useful ideas consistently and build real trust with your audience.";
for(const [name,clean] of [["backend",backendSanitize(dirty)],["frontend",frontSanitize(dirty)]]){
 assert.ok(!/here's a social media post|\*\*|\b(?:Post|Caption|Description|Image|Body|CTA|Hashtags):/i.test(clean),name+" sanitizer must remove chatter, Markdown and labels");
 assert.ok(!/blurred image|image suggestion|image prompt/i.test(clean),name+" sanitizer must remove image notes");
 assert.equal((clean.match(/A smarter way to grow your creator brand\./g)||[]).length,1,name+" sanitizer must deduplicate repeated post blocks");
 assert.ok(clean.includes("What will you create today?"),name+" sanitizer must preserve the call to action");
 assert.ok(clean.includes("#CreatorGrowth"),name+" sanitizer must preserve hashtags");
}
assert.match(backend,/STRICT PUBLISHABLE POST MODE/,"Backend must apply strict publish-only prompt rules");
assert.ok(backend.includes("image_prompt:result.image_prompt"),"Backend must keep image prompt in a separate response field");
assert.ok(backend.includes('const cleanReply=intent==="post_draft"?sanitizePublishablePost'),"Backend must sanitize outgoing post responses");
assert.ok(widget.includes("navigator.clipboard?.writeText(postText(adaptPack(base,active)))"),"Copy Text must use the clean final post formatter");
assert.ok(widget.includes("post=postText(p)"),"Use Post must insert the clean final post formatter");
assert.ok(widget.includes("pack.image_prompt=String(result.image_prompt"),"Frontend must keep image_prompt separate from caption text");
assert.ok(!widget.includes('p.body=base.body+"\\n\\n"+base.cta'),"Platform adaptation must not duplicate the CTA inside the body");
console.log("AI post cleanup checks passed: strict prompt, backend sanitizer, frontend sanitizer, no image prompt in caption, clean Copy/Use Post and duplicate removal.");