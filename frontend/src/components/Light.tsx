import { useEffect, useRef } from 'react';

/* The line of light. Brightness comes from the exact in-scatter of a glowing segment, so its ends fall off like a
   real beam's. It is tungsten-warm at your end and daylight-cold at theirs. */
const FRAGMENT = `
precision highp float;
uniform vec2 size; uniform float time, line, head, reach, power, gap, flash;
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float haze(vec2 p){ return noise(p)*.55+noise(p*2.1+7.)*.3+noise(p*4.3+3.)*.15; }
float segment(float a,float b,float x,float d){ return b<=a?0.:(atan((b-x)/d)-atan((a-x)/d))/d; }
void main(){
  float w=size.x/size.y;
  vec2 p=gl_FragCoord.xy/size.y;
  float x=p.x, y=p.y-(1.-line), below=step(y,0.);
  float d=sqrt(y*y+1.6e-6);
  float end=head*w, hole=gap*.07;
  float solid=segment(-.4,min(end,mix(9.,.5*w-hole,step(.001,gap))),x,d)
    +step(.001,gap)*segment(.5*w+hole,end,x,d);
  float shimmer=.55+.45*sin(x*9.-time*2.2);
  float faint=segment(end,max(end,reach*w),x,d)*.035*shimmer;
  float air=.45+1.1*haze(vec2(x*2.2-time*.05,y*3.4+time*.03));
  float light=(solid*.0052*mix(air,1.,smoothstep(.02,.0,d))+faint*.0052)*power;
  vec2 tip=vec2(x-end,y);
  light+=power*(1.-gap)*.0011/(dot(tip,tip)+.0004);
  light+=power*(1.-gap)*.05*exp(-abs(tip.x)*70.)*exp(-abs(tip.y)*5.);
  light+=flash*.010*segment(-.4,w+.4,x,d);
  /* The floor: darker, and brushed so the light breaks into streaks. */
  float brushed=.35+.5*noise(vec2(x*3.,y*160.));
  light*=mix(1.,brushed,below*smoothstep(0.,.03,-y));
  vec3 color=mix(vec3(1.,.70,.42),vec3(.50,.72,1.),smoothstep(.05,.95,x/w));
  color=mix(color,vec3(1.,.22,.10),gap*smoothstep(.55,.0,abs(x-.5*w)));
  vec3 c=1.-exp(-color*light*1.25);
  c+=(hash(gl_FragCoord.xy+fract(time))-.5)/160.;
  gl_FragColor=vec4(c,1.);
}`;

export interface LightProps {
  /** Where the light has got to, 0 to 1. */
  head: number;
  /** How far the faint line runs ahead of it. */
  reach?: number;
  /** Height of the line on the screen, 0 to 1. */
  line: number;
  power?: number;
  broken?: boolean;
  /** Let the pointer, or a file being dragged, pull the light along. */
  follow?: boolean;
  /** Change this to fire one bright pulse. */
  pulse?: number;
}

function program(gl: WebGLRenderingContext) {
  const program = gl.createProgram()!;
  for (const [type, source] of [[gl.VERTEX_SHADER, 'attribute vec2 p;void main(){gl_Position=vec4(p,0,1);}'], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, 'p');
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  return program;
}

export function Light(props: LightProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const latest = useRef(props);
  const wake = useRef(() => {});
  useEffect(() => { latest.current = props; wake.current(); });

  useEffect(() => {
    const canvas = ref.current!;
    const stage = canvas.parentElement!;
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
    let shader = gl && program(gl);
    canvas.hidden = !shader;
    stage.classList.toggle('plain', !shader);

    const now = { head: 0, reach: 0, line: latest.current.line, power: still.matches ? 1 : 0, gap: 0, flash: 0 };
    let pointer: number | null = null, pulse = latest.current.pulse ?? 0, before = 0, frame = 0;

    const draw = (at: number) => {
      frame = 0;
      const { head, reach = 0, line, power = 1, broken, follow, pulse: next = 0 } = latest.current;
      const dt = Math.min((at - before) / 1000, .05);
      before = at;
      const ease = (from: number, to: number, speed: number) => still.matches ? to : from + (to - from) * (1 - Math.exp(-speed * dt));
      now.head = ease(now.head, follow && pointer !== null && !still.matches ? pointer : head, follow ? 7 : 5);
      now.reach = ease(now.reach, reach, 3);
      now.line = ease(now.line, line, 8);
      now.power = ease(now.power, power, 4);
      now.gap = ease(now.gap, broken ? 1 : 0, 9);
      if (next !== pulse) { pulse = next; now.flash = still.matches ? 0 : 1; }
      now.flash = ease(now.flash, 0, 2.4);
      stage.style.setProperty('--x', now.head.toFixed(4));
      stage.style.setProperty('--line', now.line.toFixed(4));
      if (gl && shader) {
        const scale = Math.min(devicePixelRatio, 1.5);
        const width = Math.round(canvas.clientWidth * scale), height = Math.round(canvas.clientHeight * scale);
        if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
        gl.viewport(0, 0, width, height);
        gl.uniform2f(gl.getUniformLocation(shader, 'size'), width, height);
        gl.uniform1f(gl.getUniformLocation(shader, 'time'), still.matches ? 0 : at / 1000 % 1000);
        for (const [name, value] of Object.entries(now)) gl.uniform1f(gl.getUniformLocation(shader, name), value);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      if (!still.matches) request();
    };
    const request = () => { if (!frame) frame = requestAnimationFrame(draw); };
    const move = (event: MouseEvent) => { pointer = event.clientX / innerWidth; };
    const touch = (event: PointerEvent) => { if (event.pointerType === 'mouse') move(event); };
    const leave = () => { pointer = null; };
    const lost = (event: Event) => { event.preventDefault(); shader = null; };
    const restored = () => { shader = gl && program(gl); request(); };

    wake.current = request;
    request();
    addEventListener('resize', request);
    addEventListener('pointermove', touch);
    addEventListener('dragover', move);
    document.addEventListener('pointerleave', leave);
    still.addEventListener('change', request);
    canvas.addEventListener('webglcontextlost', lost);
    canvas.addEventListener('webglcontextrestored', restored);
    return () => {
      cancelAnimationFrame(frame);
      wake.current = () => {};
      removeEventListener('resize', request);
      removeEventListener('pointermove', touch);
      removeEventListener('dragover', move);
      document.removeEventListener('pointerleave', leave);
      still.removeEventListener('change', request);
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', restored);
    };
  }, []);

  return <canvas ref={ref} className="light" aria-hidden="true" />;
}
