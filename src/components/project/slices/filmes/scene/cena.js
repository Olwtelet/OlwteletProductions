// Abertura da home, "Convergência": a cena em WebGL2 e o roteiro dela. Roda num worker, num OffscreenCanvas, para a tarefa
// longa do app.js não tirar quadro nenhum da abertura; quem o cria e fala com ele é local-abertura.js. Conceito, tempos e
// limites em docs/TEMA.md, "Abertura".
//
// Uma TV de tubo liga na carta de teste, perde o sincronismo, e a imagem que sobe no lugar dela é a sessão: o nome do site, recortado
// numa parede preta. Três lâmpadas, vermelha, verde e azul, acendem atrás dela, fora de lugar: a luz atravessa as letras, corta a névoa
// e cai no chão. Onde duas se cruzam nascem o amarelo, o ciano e o magenta, e onde as três se somam, o branco: são as sete barras da
// carta, e nenhuma delas é pintada. Os três canhões se alinham, o nome fecha, falta o acento do Á, e a TV desliga: a imagem inteira se
// espreme numa linha. No escuro, um pulso corre por essa linha até o acento, e o acento faz o caminho ao contrário: a luz branca entra
// nele, sai aberta nas sete barras, e elas caem no chão como a carta do começo. O nome acende em branco. Na saída, a câmera entra
// pelo acento, as barras se abrem em volta dela e se somam no branco que toma a tela.
//
// Nada aqui é imagem pronta: cada ponto da névoa e do chão pergunta às três lâmpadas se a reta até elas passa por uma letra. A única
// textura é a máscara do nome (tools/gerar-abertura.mjs): no canal vermelho o nome sem o acento do Á, no verde só o acento.
(function (raiz) {
  'use strict';

  // ---------------------------------------------------------------------------------------------------------------- sombreadores
  const VERT = `#version 300 es
void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); gl_Position=vec4(p*2.-1.,0.,1.); }`;

  // O mundo: a parede é o plano z=0, o chão é y=0, as lâmpadas ficam em z<0 e a câmera em z>0.
  const COMUM = `#version 300 es
precision highp float; precision highp sampler2D; precision highp sampler3D;
uniform vec2 uRes; uniform float uT, uQuadro;
uniform vec3 uCam, uFrente, uDireita, uCima; uniform float uFoco;
uniform sampler2D uMasc; uniform vec4 uNome;      // meia largura, meia altura, altura do centro, texels por unidade
uniform float uAcento;                            // o acento do Á: fechado em 0, aberto em 1; acima disso, mais forte que as letras
uniform vec3 uLamp[3]; uniform vec3 uPot, uObt;   // posição, potência e obturador de cada lâmpada (vermelha, verde, azul)
uniform float uNevoa, uDisco;                     // densidade da névoa; raio da lâmpada, que dá a penumbra
uniform sampler3D uRuido;
// as primárias vazam um pouco umas nas outras, como as de um tubo de verdade, e a soma das três é branco exato
const mat3 TINTA=mat3(.87,.075,.045, .075,.835,.10, .055,.09,.855);
vec2 recorte(vec2 q, float lod){                  // x: o nome sem o acento; y: só o acento
  vec2 uv=vec2(q.x/uNome.x,-(q.y-uNome.z)/uNome.y)*.5+.5;
  vec2 b=.5-abs(uv-.5), e=exp2(lod)*1.5/vec2(textureSize(uMasc,0));
  if(min(b.x,b.y)<=0.) return vec2(0.);
  vec2 m=textureLod(uMasc,uv,lod).rg, f=smoothstep(vec2(0.),e,b);
  return m*f.x*f.y;
}
uniform vec4 uAvanco;                             // a onda que sai do acento: centro, raio, e quanto passa de luz onde ela ainda não chegou
float mascara(vec2 q, float lod){
  float onda=uAvanco.w<1.?mix(uAvanco.w,1.,1.-smoothstep(uAvanco.z-1.6,uAvanco.z,distance(q,uAvanco.xy))):1.;
  return dot(recorte(q,lod),vec2(onda,uAcento));
}
// as sete barras da carta são as sete somas das três luzes: 7, 6, 5, 4, 3, 2, 1 em binário (verde 4, vermelho 2, azul 1)
vec3 somas(int i){ int n=7-clamp(i,0,6); return vec3((n>>1)&1,(n>>2)&1,n&1); }
vec3 faixas(float u, float mole){ float f=floor(u+.5); int i=int(f); return mix(somas(i-1),somas(i),smoothstep(-mole,mole,u-f)); } // u de 0 a 7
// o azul pesa menos no olho: onde ele não é parte do branco, ganha um reforço
vec3 pesa(vec3 b, vec3 mais){ return b*mix(mais,vec3(1.),b.r*b.g*b.b); }
uniform vec3 uPrisma, uLequeX, uLequeY;            // o acento e o plano do leque, que a câmera em repouso vê de frente
uniform vec4 uLeque; uniform float uBranco;       // ângulos do branco e do azul, quantas barras já saíram, força; na saída, as sete voltam a ser uma luz só
// a luz branca que entra no acento sai dele em barras. x: em que barra cai o ponto (0 a 7); y: quanto de luz já chegou ali; z: um pixel, em barras
vec3 setor(vec3 P, float px){
  vec3 v=P-uPrisma; vec2 q=vec2(dot(v,uLequeX),dot(v,uLequeY)); float r=length(q), f=7./(uLeque.y-uLeque.x), u=(atan(q.y,q.x)-uLeque.x)*f, e=min(.5,px/max(r,px)*f);
  float vai=clamp((uLeque.z-clamp(floor(u),0.,6.))/4.5,0.,1.), ate=vai>=1.?1e3:10.*(1.-(1.-vai)*(1.-vai)*(1.-vai));
  return vec3(u,mix(smoothstep(-e,e,u)*(1.-smoothstep(7.-e,7.+e,u)),1.,smoothstep(.85,1.,uBranco))*(1.-smoothstep(ate-.8,ate,r)),e); // com a volta completa as duas pontas se tocam, e a emenda some
}
vec3 barras(float u, float e){ return mix(pesa(faixas(u,e),vec3(1.08,1.,1.5)),vec3(1.),uBranco); }
uniform vec4 uFeixe; uniform vec3 uPulso; uniform float uCauda; // o fio de luz: onde acaba à direita, altura, meia espessura, força; o pulso que corre nele: ponta, cauda, força; onde o fio começa à esquerda
float feixe(vec2 q, float px){
  if(uFeixe.w+uPulso.z<=0.) return 0.;
  float e=max(uFeixe.z,px*.7), d=abs(q.y-uFeixe.y)/e, perfil=(exp(-d*d)+.03*exp(-d*.2))*uFeixe.z/e, longe=mix(.22,1.,smoothstep(uPrisma.x-uNome.x*1.8,uPrisma.x,q.x));
  return perfil*(uFeixe.w*longe*smoothstep(uCauda-1.6,uCauda,q.x)*(1.-smoothstep(uFeixe.x-e,uFeixe.x+e,q.x))+uPulso.z*(1.-smoothstep(uPulso.x-.03,uPulso.x+.03,q.x))*smoothstep(uPulso.x-uPulso.y,uPulso.x,q.x));
}
vec3 raio(vec2 px){ vec2 p=(px*2.-uRes)/uRes.y; return normalize(uFrente*uFoco+uDireita*p.x+uCima*p.y); }
float ruido(vec3 p){ return texture(uRuido,p).r; }
// quanto da lâmpada k chega ao ponto P: a reta entre os dois cruza a parede em q
float chega(vec3 P, int k){
  vec3 L=uLamp[k]; float d=-L.z, t=d/(d+P.z); vec2 q=L.xy+(P.xy-L.xy)*t;
  float m=mascara(q,log2(max(1.,uDisco*P.z/(d+P.z)*uNome.w)));
  // o obturador: a vermelha abre da esquerda para a direita, a verde ao contrário e a azul de cima para baixo
  vec2 n=vec2(q.x/uNome.x,(uNome.z-q.y)/uNome.y)*.5+.5; float s=k==0?n.x:k==1?1.-n.x:n.y;
  return m*(1.-smoothstep(uObt[k]*1.25-.25,uObt[k]*1.25,s));
}
`;

  // A névoa, em resolução menor: a luz somada ao longo de cada raio de visão
  const VOLUME = COMUM + `
uniform int uPassos; uniform bool uJuntas; out vec4 cor;
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
float fase(float c){ const float g=.6; return (1.-g*g)/pow(1.+g*g-2.*g*c,1.5)*.0796; } // a névoa espalha mais para a frente
void main(){
  vec3 d=raio(gl_FragCoord.xy), o=uCam; float ini=.05;
  if(d.z<-1e-4) ini=max(ini,(13.-o.z)/d.z);       // a névoa só existe nos 13 à frente da parede
  float fim=ini+40.;
  if(d.z<-1e-4) fim=min(fim,-o.z/d.z);
  if(d.y<-1e-4) fim=min(fim,-o.y/d.y);
  if(fim<=ini){ cor=vec4(0.); return; }
  float j=fract(ign(gl_FragCoord.xy)+uQuadro*.61803398875), N=float(uPassos), tam=fim-ini; vec3 soma=vec3(0.);
  for(int i=0;i<uPassos;i++){
    float a=(float(i)+j)/N, s=ini+tam*a*(.45+.55*a), ds=tam*(.45+1.1*a)/N;
    vec3 P=o+d*s; if(P.z<=.01) continue;
    float n=ruido(P*vec3(.07,.09,.07)+vec3(uT*.006,-uT*.012,uT*.01))*.65+ruido(P*vec3(.21,.27,.21)+vec3(-uT*.02,-uT*.03,uT*.015))*.35;
    float dens=uNevoa*(.35+1.5*smoothstep(.3,.75,n))*mix(1.2,.6,clamp(P.y/7.,0.,1.))*smoothstep(13.,9.,P.z);
    vec3 li=vec3(0.);
    for(int k=0;k<3;k++){ if(uPot[k]<=0.) continue; vec3 v=P-uLamp[k]; float r2=dot(v,v), l=chega(P,k)*fase(dot(v,-d)/sqrt(r2))*60./(r2+6.); if(uJuntas){ li=uPot*l; break; } li[k]=uPot[k]*l; }
    soma+=li*dens*ds*exp((ini-s)*uNevoa*.3);
  }
  cor=vec4(TINTA*soma,1.);
}`;

  // Parede e chão, em resolução cheia, mais a névoa
  const SUPERFICIE = COMUM + `
uniform sampler2D uVol; uniform vec2 uFranja[3];
uniform vec4 uPleno;                              // brilho do nome antes e depois da onda, do acento, e o quanto a lâmpada se nota atrás do nome
uniform float uAlcance, uOnda, uBorda;            // até onde o nome já acendeu; raio da onda que sai do acento; desfoque da borda na saída
uniform vec4 uQuinaX; uniform vec2 uQuinaY;       // os quatro cantos do acento, no mundo
uniform float uBarras; uniform vec3 uCanhao;      // quanto das barras da carta aparece dentro das letras, e o quanto cada canhão está fora do lugar
uniform vec3 uChao;                               // a carta no chão: onde acabam as barras, a faixa trocada e a faixa de baixo
out vec4 cor;
float h2(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1.,0.)),f.x),mix(h2(i+vec2(0.,1.)),h2(i+1.),f.x),f.y); }
// o acento por fórmula, e não pela máscara: a câmera entra por ele, e em qualquer tamanho a borda é exata
float acento(vec2 p, float px){
  float v=clamp((uQuinaY.x-p.y)/(uQuinaY.x-uQuinaY.y),0.,1.), e=mix(uQuinaX.x,uQuinaX.w,v), d=mix(uQuinaX.y,uQuinaX.z,v), b=max(px,uBorda);
  vec4 q=vec4(p.x-e,d-p.x,uQuinaY.x-p.y,p.y-uQuinaY.y); return smoothstep(-b,b,min(min(q.x,q.y),min(q.z,q.w)));
}
// a lâmina de luz entre o acento e o chão. Dentro da área do nome ela é mais fraca e contorna as letras, para o branco continuar lendo
vec3 lamina(vec3 o, vec3 d, vec2 naParede, out float dentro){
  dentro=0.; vec3 n=cross(uLequeX,uLequeY); float s=dot(uPrisma-o,n)/dot(d,n); if(uLeque.w<=0.||s<=0.) return vec3(0.);
  vec3 P=o+d*s, u=setor(P,s/(uFoco*uRes.y*.5)); dentro=u.y; if(u.y<=0.) return vec3(0.);
  float r=distance(P,uPrisma), nev=ruido(P*vec3(.13,.17,.13)+vec3(uT*.006,-uT*.012,uT*.01))*.6+ruido(P*vec3(.34,.42,.34)+vec3(-uT*.02,-uT*.03,uT*.015))*.4;
  float base=uNome.z-uNome.y*.96, perto=recorte(naParede,log2(max(1.,.09*uNome.w))).x;
  return barras(u.x,u.z)*uLeque.w*u.y*(.06+.17*smoothstep(.3,.72,nev))/(1.+r*r*.012)*mix(1.,.5*(1.-.85*smoothstep(.02,.4,perto)),smoothstep(base-.45,base+.05,naParede.y));
}
// e onde ela chega: ao tocar o chão as barras dobram e vêm na direção de quem olha, e no fim delas está o resto da carta, a faixa trocada
// e a de baixo (-I, branco, +Q, preto). pousou: quanto da luz das barras já chegou neste ponto do chão
float pousou=0.;
vec3 troca(int i){ i=clamp(i,0,6); return (i&1)==1?vec3(0.):pesa(somas(6-i),vec3(1.,1.,1.5)); }
vec3 cartaNoChao(vec3 P, float px, float pz){
  vec3 u=setor(vec3(uPrisma.x+(P.x-uPrisma.x)/(1.+P.z*.035),0.,0.),px); if(uLeque.w<=0.||u.y<=0.||P.z>uChao.z+pz) return vec3(0.); pousou=u.y*(1.-smoothstep(uChao.z-pz,uChao.z+pz,P.z));
  float m=floor(u.x+.5), b=u.x/1.25, e=u.z/1.25; int i=int(m); vec3 c=barras(u.x,u.z), t=mix(troca(i-1),troca(i),smoothstep(-u.z,u.z,u.x-m));
  vec3 f=mix(mix(mix(vec3(0.,.09,.27),vec3(1.9),smoothstep(1.-e,1.+e,b)),vec3(.1,0.,.36),smoothstep(2.-e,2.+e,b)),vec3(.004),smoothstep(3.-e,3.+e,b));
  c=mix(mix(c,mix(t,c,uBranco),smoothstep(uChao.x-pz,uChao.x+pz,P.z)),mix(f,vec3(1.),uBranco),smoothstep(uChao.y-pz,uChao.y+pz,P.z));
  return c*uLeque.w*pousou*smoothstep(-.5,.7,P.z);
}
vec3 parede(vec3 o, vec3 d, float s){
  vec3 P=o+d*s, c=vec3(0.); float px=s/(uFoco*uRes.y*.5), lod=max(0.,log2(px*uNome.w));
  vec2 centro=vec2(dot(uQuinaX,vec4(.25)),dot(uQuinaY,vec2(.5)));
  float brilho=mix(uPleno.x,uPleno.y,1.-smoothstep(uOnda-1.6,uOnda,distance(P.xy,centro)));
  // de frente, a luz enche o recorte; antes do fim, cada cor ainda está um pouco fora do lugar
  if(uPleno.x+uPleno.y+uPleno.z>0.) for(int k=0;k<3;k++){
    // w: distância até o ponto da parede atrás do qual a câmera vê a lâmpada. O nome acende a partir dali e, em repouso, é ali que
    // ele é mais claro: é um recorte com uma lâmpada atrás, não uma letra pintada
    vec2 w=P.xy-(o.xy+(uLamp[k].xy-o.xy)*o.z/(o.z-uLamp[k].z)), a=w/uAlcance, f=P.xy+uFranja[k];
    float carta=mix(1.,pesa(faixas(clamp(((P.x+uCanhao[k])/(uNome.x*1.93)+.5)*7.,.01,6.99),.02+px),vec3(1.,1.,1.7))[k],uBarras);
    c[k]=brilho*carta*exp(-dot(a,a))*mix(1.,.45+.75*exp(-dot(w,w)/15.),uPleno.w)*smoothstep(.04,.96,recorte(f,lod).x)+uPleno.z*acento(f,px);
  }
  return c+feixe(P.xy,px);
}
void main(){
  vec3 d=raio(gl_FragCoord.xy), o=uCam, c=vec3(0.), l=vec3(0.);
  float sp=d.z<-1e-4?-o.z/d.z:1e9, sc=d.y<-1e-4?-o.y/d.y:1e9;
  vec2 naParede=sp<1e8?(o+d*sp).xy:vec2(0.,-9.);
  float noAr=1., noChao=0.;
  if(sp<sc&&sp<1e8) c=parede(o,d,sp);
  else if(sc<1e8){
    vec3 P=o+d*sc, li;
    // de raspão, um ponto da tela cobre um pedaço comprido do chão: quatro amostras ao longo dele, e a borda da letra não serrilha
    float pe=sc*sc/(max(.1,o.y)*uFoco*uRes.y*.5); int n=pe>.012?4:1; vec3 passo=normalize(vec3(d.x,0.,d.z))*pe/float(n);
    for(int k=0;k<3;k++){
      if(uPot[k]<=0.){ li[k]=0.; continue; }
      vec3 v=P-uLamp[k]; float r2=dot(v,v), r1=sqrt(r2), m=0.; for(int i=0;i<n;i++) m+=chega(P+passo*(float(i)-float(n-1)*.5),k);
      li[k]=uPot[k]*m/float(n)*(uLamp[k].y/r1*.8+1.5*pow(max(0.,dot(reflect(v/r1,vec3(0.,1.,0.)),-d)),7.))*46./(r2+6.);
    }
    float g=vn(P.xz*.8+3.), g2=vn(P.xz*mat2(.8,.6,-.6,.8)*4.3), g3=vn(P.xz*mat2(.28,.96,-.96,.28)*19.)*(1.-smoothstep(4.,16.,sc));
    c=li*(.17+.2*g)*(.6+.45*g2+.4*g3);                 // cimento queimado: manchas largas, desgaste e grão
    float devolve=max(uPleno.x,uPleno.y*step(.1,uOnda));
    if(devolve>0.){ // o piso devolve um pouco do nome
      vec3 r=reflect(d,vec3(0.,1.,0.)); r.x+=(g2-.5)*.006; if(r.z<0.){ float s=-P.z/r.z; vec3 Q=P+r*s; c+=devolve*.05*min(1.,mascara(Q.xy,log2(max(1.,s*.06*uNome.w))))*exp(-P.z*.12); }
    }
    l=cartaNoChao(P,sc/(uFoco*uRes.y*.5),pe*.7)*(.17+.2*g)*(.6+.45*g2+.4*g3)*1.35;
    if(uFeixe.w>0.){ vec3 r=reflect(d,vec3(0.,1.,0.)); if(r.z<0.) c+=.02*feixe((P+r*(-P.z/r.z)).xy,.04)*exp(-P.z*.12); }
    c*=1.-smoothstep(9.,26.,P.z); noChao=1.; noAr=0.;
  }
  float dentro; l+=lamina(o,d,naParede,dentro)*noAr; if(noChao>.5) dentro=pousou; c*=1.-.85*dentro*noChao; // onde caem as barras, a luz branca cede lugar
  vec2 uv=gl_FragCoord.xy/uRes, e=1./vec2(textureSize(uVol,0));
  vec3 v=texture(uVol,uv).rgb*.36+.16*(texture(uVol,uv+e*vec2(1.2,.4)).rgb+texture(uVol,uv+e*vec2(-1.2,-.4)).rgb+texture(uVol,uv+e*vec2(-.4,1.2)).rgb+texture(uVol,uv+e*vec2(.4,-1.2)).rgb);
  // dentro do nome as barras são as da carta: a cor é a do sinal, quase sem o vazamento das lâmpadas
  cor=vec4(mix(TINTA*c,c,.75*(1.-noChao)*uBarras)+v*(1.-.75*dentro)+l+dot(l,vec3(.02)),1.);
}`;

  // Poeira: cada grão só acende dentro de um feixe, na cor da lâmpada que o alcança
  const POEIRA_V = COMUM + `
uniform float uPlano, uGrao; out vec3 vCor; out float vMole;
float h(float n){ return fract(sin(n*127.1+11.7)*43758.5453); }
void main(){
  float i=float(gl_VertexID); vec3 s=vec3(h(i),h(i+.37),h(i+.71)), caixa=vec3(16.,7.,12.), c0=vec3(-8.,0.,.3);
  vec3 P=s*caixa+vec3(.25*sin(uT*.21+i),uT*(.05+.09*s.x)*(s.y>.5?1.:-1.),.25*cos(uT*.17+i*1.7)); P=c0+mod(P,caixa);
  vec3 v=P-uCam, q=vec3(dot(v,uDireita),dot(v,uCima),dot(v,uFrente));
  gl_Position=q.z<.25?vec4(2.,2.,2.,1.):vec4(q.x*uFoco*uRes.y/uRes.x,q.y*uFoco,q.z-.1,q.z);
  vec3 li; for(int k=0;k<3;k++){ vec3 w=P-uLamp[k]; float r2=dot(w,w), cs=dot(w,-v)/sqrt(r2*dot(v,v)); li[k]=uPot[k]*chega(P,k)*(.25+2.2*pow(max(0.,cs),6.))*60./(r2+6.); }
  float foco=abs(q.z-uPlano)/q.z, px=min(uRes.x,uRes.y)*.001*(1.+foco*2.2)*(1.+.8*h(i+.13))*clamp(6./q.z,.6,3.);
  gl_PointSize=max(1.,px*2.); vMole=clamp(foco,0.,1.); vCor=TINTA*li*min(1.,1./(px*px))*uGrao*(.14+4.6*pow(h(i+.53),7.));
}`;
  const POEIRA_F = `#version 300 es
precision highp float; in vec3 vCor; in float vMole; out vec4 cor;
void main(){ float r=length(gl_PointCoord*2.-1.); cor=vec4(vCor*(1.-smoothstep(.55,1.,r))*mix(1.,.6+.5*smoothstep(.3,.9,r),vMole),0.); }`;

  // Halação: a luz forte se espalha dentro do filme
  const DESCE = `#version 300 es
precision highp float; precision highp sampler2D; uniform sampler2D uA; uniform float uTeto; out vec4 cor;
void main(){ vec2 e=1./vec2(textureSize(uA,0)), uv=gl_FragCoord.xy*2.*e; vec3 c=vec3(0.);
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++) c+=min(texture(uA,uv+vec2(x,y)*e*1.5).rgb,vec3(uTeto))*float((2-abs(x))*(2-abs(y))); cor=vec4(c/16.,1.); }`;
  const SOBE = `#version 300 es
precision highp float; precision highp sampler2D; uniform sampler2D uA,uB; out vec4 cor;
void main(){ vec2 e=1./vec2(textureSize(uA,0)), uv=gl_FragCoord.xy/vec2(textureSize(uB,0)); vec3 c=vec3(0.);
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++) c+=texture(uA,uv+vec2(x,y)*e).rgb*float((2-abs(x))*(2-abs(y))); cor=vec4(mix(texture(uB,uv).rgb,c/16.,.74),1.); }`;
  // Revelação: exposição, curva e a TV. Até "desliga" o que se vê é um sinal de vídeo num tubo, e os defeitos são os dele, nunca os de fita:
  // a cor tem menos definição que o brilho e escorre para a direita, um xadrez fino anda onde ela muda, o chuvisco sobe quando a luz falta, e
  // o quadro pode perder o sincronismo. O tubo põe as linhas de varredura e o vidro curvo de cantos redondos. Depois a luz é livre, e só as
  // linhas ficam, tão fracas quanto as do resto do site. Na saída, uClarao é a luz que toma o quadro. Ela chega branca, amarela pelas bordas
  // enquanto espera a home (uEspera) e depois esfria como um filamento (uApaga): de fora para dentro, o azul primeiro e o vermelho por
  // último. O alfa cai junto, e a home aparece de dentro da luz
  const REVELA = `#version 300 es
precision highp float; precision highp sampler2D; uniform sampler2D uA,uB; uniform vec2 uRes; uniform float uExp,uHalo,uQuadro,uT,uClarao,uEspera,uApaga; out vec4 cor;
uniform vec4 uVidro;                              // curvatura, moldura, cor que escorre, grão
uniform vec4 uTv;                                 // força das linhas, chuvisco, tremor das linhas, xadrez da cor
uniform vec4 uFio;                                // o fio em que a imagem abre e fecha: altura, quanto ela está aberta, meia espessura e força
uniform vec4 uCanhoes, uSolta;                    // força de cada canhão na carta e a inclinação do quadro; quanto cada canhão saiu do lugar e a cor da carta
uniform vec2 uRola;                               // rolagem, em quadros, e quantos quadros ainda são a carta
uniform float uLinha;                             // período das linhas, em pixels
uniform float uJanela;                            // a janela: em 0, o tubo é 4:3, como o de toda TV da época da carta; em 1, é a tela inteira
vec2 jan=vec2(1.);
const vec3 Y=vec3(.299,.587,.114);
float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
// a carta de barras da SMPTE (EG 1-1990). Em cima, as sete somas de três canhões a 75%: 7, 6, 5, 4, 3, 2, 1 em binário (verde 4, vermelho 2,
// azul 1). Depois a faixa trocada, e a de baixo com -I, branco, +Q, preto e o ajuste de brilho: das três faixas
// dele, numa TV bem regulada só a última aparece, de leve
vec3 carta(vec2 q){
  float x=clamp(q.x,0.,.9999)*7.; int i=int(x), n=q.y<.67?7-i:q.y<.75&&(i&1)==0?i+1:0;
  if(q.y<.75) return .75*vec3((n>>1)&1,(n>>2)&1,n&1);
  if(x<1.25) return vec3(0.,.247,.411); if(x<2.5) return vec3(1.); if(x<3.75) return vec3(.256,0.,.466);
  return vec3(x>5.6667&&x<6.?.04:0.);
}
vec3 filme(vec3 c){ c=clamp(c*(2.51*c+.03)/(c*(2.43*c+.59)+.14),0.,1.); return pow(c,vec3(1./2.2)); }
// o sinal: os quadros passam um depois do outro, com o intervalo preto entre eles (483 linhas visíveis em 525)
vec3 sinal(vec2 s, bool halo){
  float v=1.-s.y+uRola.x, n=floor(v/1.087); v-=n*1.087; if(v>1.) return vec3(0.);
  if(n<uRola.y){
    vec3 c; for(int i=0;i<3;i++) c[i]=uCanhoes[i]*carta(vec2(fract(s.x+uSolta[i]),v))[i];
    return mix(vec3(dot(c,Y)),c,uSolta.w)*.86+.012;
  }
  vec2 z=(vec2(s.x,1.-v)-.5)*jan+.5; vec3 k=textureLod(uA,z,0.).rgb; if(halo) k+=textureLod(uB,z,0.).rgb*uHalo;
  k*=1.-.4*smoothstep(.25,.95,length((z-.5)*vec2(uRes.x/uRes.y*.75,1.05)));
  return filme(k*uExp*(1.+30.*uClarao*uClarao));
}
void main(){
  vec2 uv=gl_FragCoord.xy/uRes, p=uv*2.-1., asp=vec2(uRes.x/uRes.y,1.); float r=length(p)*.7071, vidro=1.; vec3 c=vec3(0.);
  if(uClarao<1.){
    jan=mix(min(vec2(1.),vec2(1.3333/asp.x,asp.x/1.3333)),vec2(1.),uJanela); p/=jan; asp*=jan;
    vec2 q=p*(1.+.02*uVidro.y+uVidro.x*p.yx*p.yx);
    if(uVidro.y>0.){ vec2 a=abs(q)*asp-asp+.1; float sd=length(max(a,0.))+min(max(a.x,a.y),0.)-.1; vidro=mix(1.,1.-smoothstep(-.008,.002,sd),uVidro.y); }
    vec2 s=q*.5+.5; float y0=s.y, campo=floor(uT*60.), linha=floor(gl_FragCoord.y/uLinha); s.y=(s.y-uFio.x)/max(uFio.y,1e-3)+uFio.x;
    if(s.y>0.&&s.y<1.){
      s.x+=uCanhoes.w*((.5-s.y)+.35*exp((s.y-1.)*18.))+uTv.z*(h(vec2(linha,campo))-.5); // a inclinação e o gancho no alto de quem perdeu o sincronismo
      // o brilho fica onde está; só a cor escorre, e onde ela muda aparece o xadrez da subportadora
      float dx=.0056*max(1.,1.33/asp.x); vec3 m=vec3(0.); int n=uVidro.z>0.?5:1;
      for(int i=0;i<n;i++){ vec2 o=i<2?vec2(0.,.8):i==2?vec2(.7,1.):i==3?vec2(1.6,.8):vec2(-.5,.6); vec3 x=sinal(s-vec2(dx*o.x,0.),i==0); if(i==0) c=x; else m+=x*o.y; }
      if(uVidro.z>0.){
        m/=3.2; m-=dot(m,Y); vec3 cr=c-dot(c,Y); c=dot(c,Y)+mix(cr,m,uVidro.z)+uTv.w*length(cr-m)*cos(6.2831853*(gl_FragCoord.x/uRes.x*188.5*asp.x/1.33+.5*linha+2.5*uT));
      }
      if(uTv.y>0.) c+=uTv.y*(h(vec2(floor(gl_FragCoord.x/uLinha*1.2),linha)+campo*vec2(7.,3.))*2.-.9);
      c=max(c,0.);
    }
    if(uFio.w>0.){ float d=abs(y0-uFio.x)*jan.y/uFio.z; c+=uFio.w*(exp(-d*d)+.16*exp(-d*.24)+.05*exp(-d*.05))*vec3(.93,.97,1.); }
  }
  // as linhas: onde a imagem é clara o feixe engorda e quase as fecha. São retas, mesmo com o vidro curvo, e o perfil é um seno: não fazem moiré
  if(uTv.x>0.) c*=1.-uTv.x*(1.-.7*min(1.,dot(c,Y)))*(.5+.5*cos(6.2831853*gl_FragCoord.y/uLinha));
  c=mix(c,mix(vec3(1.,.985,.95),vec3(.86,.70,.44),smoothstep(.05,1.,uEspera*(.25+length(uv*2.-1.)*.7071))),smoothstep(.55,1.,uClarao)); // o quadro estoura pela exposição; a cor chapada só entra no fim
  vec3 resto=1.-smoothstep(vec3(.12,.04,0.),vec3(1.,.8,.62),vec3(clamp(uApaga*1.6-.6*(1.-r),0.,1.)));
  vec2 g=floor(gl_FragCoord.xy); float n=h(g+fract(uQuadro*.731)*917.)+h(g*1.7+fract(uQuadro*.317)*533.)-1.; // triangular: também desfaz as faixas do quase preto
  float al=max(resto.r,max(resto.g,resto.b)); cor=vec4(clamp((c+n*uVidro.w*(1.-.65*dot(c,vec3(.333))))*resto*vidro,0.,al),al); }`;

  // ------------------------------------------------------------------------------------------------------------------- a cena
  function criarCena(gl, masc, meiaLargura) {
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('sem alvo de ponto flutuante');
    const compilar = (tipo, fonte) => { const s = gl.createShader(tipo); gl.shaderSource(s, fonte); gl.compileShader(s); return s; };
    const programas = [[VERT, VOLUME], [VERT, SUPERFICIE], [POEIRA_V, POEIRA_F], [VERT, DESCE], [VERT, SOBE], [VERT, REVELA]].map(([v, f]) => {
      const p = gl.createProgram(), s = [compilar(gl.VERTEX_SHADER, v), compilar(gl.FRAGMENT_SHADER, f)];
      s.forEach((x) => gl.attachShader(p, x)); gl.linkProgram(p); return { p, s };
    });
    // os seis são pedidos juntos, e só depois conferidos: assim o navegador compila em paralelo
    for (const x of programas) {
      if (!gl.getProgramParameter(x.p, gl.LINK_STATUS)) throw new Error(x.s.map((s) => gl.getShaderInfoLog(s)).join(' ') || gl.getProgramInfoLog(x.p));
      x.u = {};
      for (let i = gl.getProgramParameter(x.p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const n = gl.getActiveUniform(x.p, i).name; x.u[n] = gl.getUniformLocation(x.p, n); }
    }
    const [volume, superficie, poeira, desce, sobe, revela] = programas;
    gl.bindVertexArray(gl.createVertexArray());

    const param = (alvo, o) => { for (const k in o) gl.texParameteri(alvo, gl[k], gl[o[k]]); };
    const tMasc = gl.createTexture(), nome = {};
    function trocar(imagem, meia) {
      masc = imagem; nome.mx = meia; nome.my = (meia * masc.height) / masc.width; nome.cy = 1.35 + nome.my;
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tMasc); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, masc); gl.generateMipmap(gl.TEXTURE_2D);
    }
    trocar(masc, meiaLargura);
    param(gl.TEXTURE_2D, { TEXTURE_MIN_FILTER: 'LINEAR_MIPMAP_LINEAR', TEXTURE_WRAP_S: 'CLAMP_TO_EDGE', TEXTURE_WRAP_T: 'CLAMP_TO_EDGE' });

    // ruído 3D que se repete nas bordas, em três oitavas
    const M = 32, dados = new Uint8Array(M * M * M); let semente = 7;
    const sorte = () => (semente = (Math.imul(semente, 1664525) + 1013904223) >>> 0) / 4294967296;
    const grade = (n) => {
      const g = Float32Array.from({ length: n * n * n }, sorte), v = (a, b, c) => g[(c % n) * n * n + (b % n) * n + (a % n)], f = (x) => x * x * (3 - 2 * x), m = (p, q, t) => p + (q - p) * t;
      return (x, y, z) => { x *= n / M; y *= n / M; z *= n / M; const i = x | 0, j = y | 0, k = z | 0, a = f(x - i), b = f(y - j), c = f(z - k); return m(m(m(v(i, j, k), v(i + 1, j, k), a), m(v(i, j + 1, k), v(i + 1, j + 1, k), a), b), m(m(v(i, j, k + 1), v(i + 1, j, k + 1), a), m(v(i, j + 1, k + 1), v(i + 1, j + 1, k + 1), a), b), c); };
    };
    const o1 = grade(4), o2 = grade(8), o3 = grade(16);
    for (let z = 0, i = 0; z < M; z++) for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) dados[i++] = 255 * (o1(x, y, z) * 0.55 + o2(x, y, z) * 0.3 + o3(x, y, z) * 0.15);
    const tRuido = gl.createTexture(); gl.bindTexture(gl.TEXTURE_3D, tRuido); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, M, M, M, 0, gl.RED, gl.UNSIGNED_BYTE, dados); param(gl.TEXTURE_3D, { TEXTURE_MIN_FILTER: 'LINEAR', TEXTURE_MAG_FILTER: 'LINEAR' });

    let W = 0, H = 0, tVol, tCheio, menores = [], maiores = [], q = 0, limpo = true;
    const soltar = (a) => { if (a) { gl.deleteTexture(a.t); gl.deleteFramebuffer(a.f); } };
    const alvo = (w, h) => {
      const t = gl.createTexture(), f = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
      param(gl.TEXTURE_2D, { TEXTURE_MIN_FILTER: 'LINEAR', TEXTURE_MAG_FILTER: 'LINEAR', TEXTURE_WRAP_S: 'CLAMP_TO_EDGE', TEXTURE_WRAP_T: 'CLAMP_TO_EDGE' });
      gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f, w, h };
    };
    function tamanho(w, h, vw, vh) {
      [tVol, tCheio, ...menores, ...maiores].forEach(soltar); W = w; H = h; limpo = true;
      tVol = alvo(vw, vh); tCheio = alvo(w, h); menores = [];
      for (let a = w >> 1, b = h >> 1; menores.length < 6 && Math.min(a, b) > 4; a >>= 1, b >>= 1) menores.push(alvo(a, b));
      maiores = menores.slice(0, -1).map((x) => alvo(x.w, x.h));
    }
    const usar = (x, dst) => { gl.useProgram(x.p); gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.f : null); gl.viewport(0, 0, dst ? dst.w : W, dst ? dst.h : H); };
    const textura = (x, n, un, t, alvoT) => { gl.activeTexture(gl.TEXTURE0 + un); gl.bindTexture(alvoT || gl.TEXTURE_2D, t); gl.uniform1i(x.u[n], un); };
    const triangulo = () => gl.drawArrays(gl.TRIANGLES, 0, 3);
    const comum = (x, e, w, h) => {
      const u = x.u; gl.uniform2f(u.uRes, w, h); gl.uniform1f(u.uT, e.t + 3); gl.uniform1f(u.uQuadro, q % 1024);
      gl.uniform3fv(u.uCam, e.cam); gl.uniform3fv(u.uFrente, e.frente); gl.uniform3fv(u.uDireita, e.direita); gl.uniform3fv(u.uCima, e.cima); gl.uniform1f(u.uFoco, 1 / Math.tan((e.fov * Math.PI) / 360));
      gl.uniform4f(u.uNome, nome.mx, nome.my, nome.cy, masc.width / (2 * nome.mx)); gl.uniform1f(u.uAcento, e.acento); gl.uniform4fv(u.uAvanco, e.avanco);
      gl.uniform3fv(u['uLamp[0]'], e.lamp); gl.uniform3fv(u.uPot, e.pot); gl.uniform3fv(u.uObt, e.obt); gl.uniform1f(u.uNevoa, e.nevoa); gl.uniform1f(u.uDisco, 0.05);
      gl.uniform3fv(u.uPrisma, e.prisma); gl.uniform3fv(u.uLequeX, e.lequeX); gl.uniform3fv(u.uLequeY, e.lequeY); gl.uniform4fv(u.uLeque, e.leque); gl.uniform1f(u.uBranco, e.branco); gl.uniform4fv(u.uFeixe, e.feixe); gl.uniform1f(u.uCauda, e.cauda); gl.uniform3fv(u.uPulso, e.pulso);
      textura(x, 'uMasc', 0, tMasc); textura(x, 'uRuido', 1, tRuido, gl.TEXTURE_3D);
    };
    function desenhar(e, passos, graos) {
      q++;
      const revelar = (halo) => {
        const u = revela.u; usar(revela, null); textura(revela, 'uA', 0, tCheio.t); textura(revela, 'uB', 1, halo.t); gl.uniform2f(u.uRes, W, H); gl.uniform1f(u.uExp, 1.6); gl.uniform1f(u.uHalo, e.halo);
        gl.uniform1f(u.uQuadro, q % 97); gl.uniform1f(u.uT, e.t); gl.uniform4fv(u.uVidro, e.vidro); gl.uniform4fv(u.uTv, e.tv); gl.uniform4fv(u.uFio, e.fio); gl.uniform4fv(u.uCanhoes, e.canhoes); gl.uniform4fv(u.uSolta, e.solta); gl.uniform2fv(u.uRola, e.rola); gl.uniform1f(u.uJanela, e.janela);
        gl.uniform1f(u.uLinha, 2 * Math.max(2, Math.round(H / 480))); gl.uniform1f(u.uClarao, e.clarao); gl.uniform1f(u.uEspera, e.espera); gl.uniform1f(u.uApaga, e.apaga); triangulo();
      };
      if (e.clarao >= 1) return revelar(maiores[0] || tCheio); // a luz cobre tudo: a cena por baixo nem é desenhada
      const luz = Math.max(...e.pot) > 0.001;
      gl.disable(gl.BLEND); usar(volume, tVol);
      if (luz) {
        comum(volume, e, tVol.w, tVol.h); gl.uniform1i(volume.u.uPassos, passos); gl.uniform1i(volume.u.uJuntas, e.juntas ? 1 : 0);
        if (!limpo) { gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, 0.5); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA); } // metade do quadro anterior: menos chuvisco, e um rastro de película
        triangulo(); gl.disable(gl.BLEND); limpo = false;
      } else { gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); limpo = true; }
      usar(superficie, tCheio); comum(superficie, e, W, H); const s = superficie.u;
      gl.uniform4fv(s.uPleno, e.pleno); gl.uniform1f(s.uBarras, e.barras); gl.uniform3fv(s.uCanhao, e.canhao); gl.uniform3fv(s.uChao, e.chao); gl.uniform1f(s.uAlcance, e.alcance); gl.uniform1f(s.uOnda, e.onda); gl.uniform1f(s.uBorda, e.borda); gl.uniform4fv(s.uQuinaX, e.quina.x); gl.uniform2fv(s.uQuinaY, e.quina.y); gl.uniform2fv(s['uFranja[0]'], e.franja); textura(superficie, 'uVol', 2, tVol.t); triangulo();
      if (luz && graos) { usar(poeira, tCheio); comum(poeira, e, W, H); gl.uniform1f(poeira.u.uPlano, e.plano); gl.uniform1f(poeira.u.uGrao, e.grao); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.drawArrays(gl.POINTS, 0, graos); gl.disable(gl.BLEND); }
      let a = tCheio;
      menores.forEach((b, i) => { usar(desce, b); textura(desce, 'uA', 0, a.t); gl.uniform1f(desce.u.uTeto, i ? 1e4 : 6); triangulo(); a = b; });
      for (let i = maiores.length - 1; i >= 0; i--) { usar(sobe, maiores[i]); textura(sobe, 'uA', 0, a.t); textura(sobe, 'uB', 1, menores[i].t); triangulo(); a = maiores[i]; }
      revelar(a);
    }
    return { nome, trocar, tamanho, desenhar, corte: () => { limpo = true; } };
  }

  // ----------------------------------------------------------------------------------------------------------------- o roteiro
  // Os tempos, em segundos, contados do primeiro quadro. A trilha segue a mesma grade: um compasso de quatro tempos dura 3,4 s, conta de "liga",
  // e a trava é a cabeça do terceiro. "liga": a TV abre a partir de um fio, com a carta de barras. "solta": ela perde o sincronismo e os canhões
  // azul e verde; sobram as colunas do vermelho, que viram a primeira lâmpada. "folego": as três baixam. "quase": o nome acende sem o acento,
  // com as sete barras dentro e os canhões fora de lugar; em "fecha" eles se juntam. "desliga": a imagem morre num fio de luz, na altura do
  // acento; a metade direita recolhe, a esquerda fica, e não há mais cor. "feixe": um pulso corre pelo fio. "trava": ele toca o acento, as
  // barras saem dele uma a uma até o chão, e o nome inteiro acende em branco. "enter": o botão.
  const TEMPOS = { liga: 0.5, solta: 1.9, vermelha: 2.2, verde: 3.05, azul: 3.9, folego: 4.75, quase: 5.175, fecha: 5.6, desliga: 6.025, feixe: 6.875, trava: 7.3, enter: 8.15 };
  const PASSO = 0.425 / 6; // de uma barra à próxima, quando elas saem do acento
  // Depois do ENTRAR a cena desacelera e para, e a placa descansa: o último quadro fica na tela
  const SOSSEGA = [6, 14];
  // Ao apertar ENTRAR: o mergulho no acento, e depois o tempo que a lâmpada leva para esfriar sobre a home
  // (com o botão apertado e ainda não solto, a câmera só se inclina, até SEGURA; CLARO é quando a home já pode ser montada por baixo)
  const SAIDA = 0.72, ESFRIA = 0.85, SEGURA = 0.17, CLARO = 0.28;

  // acento: os quatro cantos, em fração da máscara, medidos por tools/gerar-abertura.mjs
  // lampada: onde as três se encontram; poente: x e y dela em repouso; desvio: de quanto cada uma parte
  // leque: os ângulos das barras, do branco ao azul, em graus; nunca simétrico, para não desenhar um triângulo. chao: até onde vão as
  // barras, a faixa trocada e a de baixo, em fração do chão que aparece na tela. fio: meia espessura do feixe, em larguras de quadro. raios: a
  // luz que sai das letras na trava
  const FORMATOS = {
    // tela deitada: duas linhas; a câmera vem do chão, pela direita
    larga: {
      meiaLargura: 5, fracL: 0.76, fracA: 0.47, sobe: 0.1, acento: { x: [0.7387, 0.7611, 0.7435, 0.7281], y: [0.4809, 0.5496] }, potencia: 2.2, plano: 7, leque: [-92, -54], chao: [0.68, 0.735, 0.9], fio: 0.0011, raios: 0.5, resto: 0.034,
      lampada: [0, 7.2, -6.5], poente: [2.5, 2.5], desvio: [[-7, -1.8, 1.5], [6.6, -0.6, 1], [0.6, 5, -0.8]],
      // tempo, alvo x y z, giro e altura em graus, largura vista no alvo, campo de visão, inclinação
      camera: [[1.75, -1.5, 0.1, 1.3, 50, 9, 6.6, 60, -4], [2.95, -1.1, 0.1, 1.9, 44, 10, 8.2, 56, -3], [3.85, -0.4, 0.15, 2.9, 27, 19, 12, 50, -1], [4.8, 0, 0.9, 2.4, 7, 19, 14.5, 42, 0]],
    },
    // celular em pé: três linhas da mesma largura, como um cartaz; a câmera vem de cima do chão, quase de frente
    alta: {
      meiaLargura: 3.3, fracL: 0.86, fracA: 0.5, sobe: 0.05, acento: { x: [0.4982, 0.5358, 0.5049, 0.4775], y: [0.6058, 0.6599] }, potencia: 2.2, plano: 7, leque: [-90, -56], chao: [0.35, 0.385, 0.45], livre: 0.85, fio: 0.0022, raios: 0.4, resto: 0.03,
      lampada: [0, 8.6, -6.5], poente: [-0.05, 2.8], desvio: [[-5, -2.2, 1.5], [4.8, -0.6, 1], [0.4, 5, -0.8]],
      camera: [[1.75, -0.9, 0.1, 1.5, 34, 12, 4.4, 66, -4], [2.95, -0.7, 0.1, 2.1, 28, 14, 5.2, 62, -3], [3.85, -0.2, 0.15, 3.0, 17, 24, 6.2, 56, -1], [4.8, 0, 1.2, 2.4, 5, 20, 7.6, 46, 0]],
    },
  };

  const limita = (x) => Math.max(0, Math.min(1, x));
  const s3 = (a, b, x) => { x = limita((x - a) / (b - a)); return x * x * (3 - 2 * x); };
  const s5 = (a, b, x) => { x = limita((x - a) / (b - a)); return x * x * x * (x * (x * 6 - 15) + 10); };
  const mistura = (a, b, k) => a + (b - a) * k;
  // curva suave por pontos com tempos desiguais (Hermite, tangentes por diferença); para nas pontas
  function trilho(p, t) {
    const n = p.length; if (t <= p[0][0]) return p[0].slice(1); if (t >= p[n - 1][0]) return p[n - 1].slice(1);
    let i = 0; while (t > p[i + 1][0]) i++;
    const h = p[i + 1][0] - p[i][0], u = (t - p[i][0]) / h, u2 = u * u, u3 = u2 * u;
    const tg = (j, d) => (j === 0 ? (p[1][d] - p[0][d]) / (p[1][0] - p[0][0]) : j === n - 1 ? 0 : (p[j + 1][d] - p[j - 1][d]) / (p[j + 1][0] - p[j - 1][0]));
    return p[i].slice(1).map((_, k) => { const d = k + 1; return (2 * u3 - 3 * u2 + 1) * p[i][d] + (u3 - 2 * u2 + u) * h * tg(i, d) + (3 * u2 - 2 * u3) * p[i + 1][d] + (u3 - u2) * h * tg(i + 1, d); });
  }

  // some devagar a partir de t0: 0 antes, 1 no instante, e daí para baixo
  const cai = (t0, meia, t) => (t < t0 ? 0 : Math.exp((t0 - t) / meia));
  // o relógio do que se mexe em repouso (névoa, poeira, a lâmpada que respira): perto do fim ele freia até parar
  function vivo(t) {
    const a = TEMPOS.enter + SOSSEGA[0], b = TEMPOS.enter + SOSSEGA[1]; if (t <= a) return t;
    const u = Math.min(1, (t - a) / (b - a)); return a + (b - a) * (u - u * u * u + (u * u * u * u) / 2);
  }

  // O estado da cena no tempo t; s é o tempo desde o aperto do ENTRAR (menor que zero antes dele)
  function roteiro(t, s, apaga, f, nome, aspecto) {
    const T = TEMPOS, tinta = 0.953; // a tinta do nome ocupa 95,3% da largura da máscara
    const largF = Math.max((nome.mx * 2 * tinta) / f.fracL, ((nome.my * 2 * 0.92) / f.fracA) * aspecto);
    // com a tela em pé, as barras pousam em cima do ENTRAR. livre: onde o botão começa, em fração da altura. O quadro sobe até sobrar chão para a
    // carta acima dele, sem passar da margem de cima, e a carta acaba antes do botão
    const altF = largF / aspecto, chaoEm = 0.5 + nome.cy / altF - f.sobe, topo = 0.5 - f.sobe - nome.my / altF, sobeMais = f.livre ? limita(Math.min(chaoEm + 0.125 - f.livre, topo - 0.07)) : 0;
    const yF = nome.cy - (f.sobe + sobeMais) * altF;
    const quina = { x: f.acento.x.map((v) => (v - 0.5) * 2 * nome.mx), y: f.acento.y.map((v) => nome.cy - (v - 0.5) * 2 * nome.my) };
    // a câmera gira em torno do alvo; a distância sai da largura vista e do campo: fechar o campo sem mudar a largura afasta a
    // câmera e achata a perspectiva, e a espessura das letras some no mesmo instante em que as cores se juntam. Ela chega ao "quase"
    // já parada, espera ali, e o golpe da trava a empurra o último palmo
    let [ax, ay, az, giro, altura, larg, fov, rol] = trilho([...f.camera, [T.quase, 0, yF, 0, 0, 7, largF * 1.045, 13, 0]], t);
    const empurra = 1 - cai(T.trava, 0.6, t); if (t >= T.trava) { larg = largF * (1.045 - 0.045 * empurra); altura = 7 - empurra; }
    let clarao = 0, abre = 0;
    if (s >= 0) { // o mergulho: a câmera entra pelo acento, a última letra a acender
      const u = limita(s / SAIDA), a = s5(0, 0.55, u);
      ax = mistura(ax, quina.x.reduce((p, x) => p + x / 4, 0), a); ay = mistura(ay, (quina.y[0] + quina.y[1]) / 2, a);
      larg *= Math.exp(-6.2 * u * u * (0.35 + 0.65 * u)); fov = mistura(fov, 58, s3(0, 0.8, u)); rol += 9 * s3(0.1, 1, u);
      clarao = s3(0.68, 0.98, u); abre = s3(0, 0.6, u);
    }
    const rad = Math.PI / 180, g = giro * rad, h = altura * rad, r0 = rol * rad, dist = larg / aspecto / (2 * Math.tan((fov * rad) / 2));
    const tras = [Math.sin(g) * Math.cos(h), Math.sin(h), Math.cos(g) * Math.cos(h)], frente = tras.map((x) => -x), cam = [ax + tras[0] * dist, Math.max(0.12, ay + tras[1] * dist), az + tras[2] * dist];
    const d0 = [Math.cos(g), 0, -Math.sin(g)], c0 = [d0[1] * frente[2] - d0[2] * frente[1], d0[2] * frente[0] - d0[0] * frente[2], d0[0] * frente[1] - d0[1] * frente[0]];
    const direita = d0.map((x, i) => x * Math.cos(r0) + c0[i] * Math.sin(r0)), cima = c0.map((x, i) => x * Math.cos(r0) - d0[i] * Math.sin(r0));

    // as lâmpadas: longe uma da outra, depois quase juntas, e no "fecha" no mesmo ponto
    const v = vivo(t), junta = s5(T.fecha - 0.28, T.fecha, t), juntas = junta === 1 && t < T.trava + 0.3;
    // depois da trava elas se separam de novo, só um pouco: nas bordas da luz que sai de cada letra voltam as cores, e o meio continua branco
    const k = mistura(1, 0.05, s5(2.3, T.quase - 0.1, t)) * (1 - junta) + f.resto * s5(T.trava + 0.3, T.trava + 1.7, t);
    // depois da trava a lâmpada desce até ficar atrás do acento, por onde a câmera vai entrar; em repouso, ela só respira
    const desce = s5(T.trava - 0.1, T.trava + 2.2, t), L = [mistura(f.lampada[0], f.poente[0], desce) + 0.1 * desce * Math.sin((v - T.trava) * 0.35), mistura(f.lampada[1], f.poente[1], desce), f.lampada[2]];
    const lamp = []; f.desvio.forEach((d, i) => d.forEach((x, j) => lamp.push(L[j] + x * k * (1 + 0.05 * Math.sin(v * 0.7 + i * 2 + j)))));
    const acende = [T.vermelha, T.verde, T.azul], obt = acende.map((t0, i) => (i ? s3(t0, t0 + 0.27, t) : s3(T.solta, t0 + 0.12, t))); // a vermelha já entra acesa, com o quadro que rola

    // a exposição. No "folego" a luz baixa a um quinto; a TV desliga e não sobra nada; na trava ela volta com a onda, passa do ponto e assenta
    const golpe = t < T.trava ? 0 : cai(T.trava, 0.16, t), assenta = s3(T.trava + 0.35, T.trava + 1.9, t), fora = s3(T.desliga + 0.06, T.desliga + 0.14, t);
    // com as três acesas, as sombras das letras varrem o chão depressa: a luz baixa um terço antes, para a varredura não piscar
    const nivel = (1 - 0.35 * s3(T.azul, T.azul + 0.4, t)) * (1 - 0.8 * s3(T.folego, T.folego + 0.35, t)) * (1 - fora) + s3(T.trava + 0.2, T.trava + 0.6, t) * mistura(f.raios, 0.18, assenta);
    // cada lâmpada bate forte e assenta; quando a próxima bate, as que já estavam acesas cedem a vez por um instante. O verde pesa mais
    // no olho e o azul menos: enquanto estão separados, a potência compensa
    const pesa = [1, 0.85, 1.9], junto = s3(4.4, T.folego, t);
    const pot = acende.map((t0, i) => (t < (i ? t0 : T.solta) ? 0 : f.potencia * nivel * (1 + 1.1 * cai(t0 + 0.1, 0.4, t)) * mistura(pesa[i], 1, junto) * acende.reduce((p, t1, j) => p * (j > i ? 1 - 0.45 * s3(t1 + 0.06, t1 + 0.26, t) * (1 - s3(t1 + 0.4, t1 + 1.1, t)) : 1), 1)));

    // o nome, visto de frente: antes da onda, com as barras dentro, e depois de "desliga" nada; depois da onda, em branco; e o acento
    const branca = s3(0.38, 0.64, s < 0 ? 0 : s / SAIDA), segura = 1 - 0.9 * abre + 1.2 * branca, nasce = s3(T.quase - 0.1, T.quase + 0.08, t);
    const pleno = [0.42 * nasce * (1 - fora) * segura, (2.2 - 0.6 * assenta) * segura, t < T.trava ? 0 : (2 + 8 * golpe) * segura, assenta * (1 - abre)];
    const abertoEm = s3(T.quase - 0.12, T.quase + 0.16, t), alcance = abertoEm >= 1 ? 1e3 : 0.9 + 3.6 * abertoEm + 60 * Math.pow(abertoEm, 5);
    const solto = (1 - s5(T.quase + 0.1, T.fecha, t)) * nome.mx * 0.16, canhao = [-solto, 0.35 * solto, solto];
    // a onda sai do acento depois das primeiras barras e acelera até a última letra; nas letras, na névoa e no chão, o que ela ainda não alcançou continua no escuro
    const onda = t < T.trava + 0.2125 ? -1 : 3.4 * nome.mx * Math.pow(limita((t - T.trava - 0.2125) / 0.4), 1.3);
    const fr = 0.05 * (nome.mx / 5) * (1 - junta) + abre * 0.008, franja = [fr, 0.25 * fr, -0.9 * fr, 0.2 * fr, 0.05 * fr, -0.9 * fr];
    const px = quina.x.reduce((p, x) => p + x / 4, 0), py = (quina.y[0] + quina.y[1]) / 2, acento = t < T.trava ? 0 : 1;
    const avanco = [px, py, onda, t < T.trava || t > T.trava + 0.75 ? 1 : 0];

    // o fio: a última linha da TV, na altura do acento. A metade direita recolhe até ele e a esquerda fica, quase apagada, até o pulso passar
    const recolhe = s3(T.desliga + 0.13, T.desliga + 0.42, t), corre = limita((t - T.feixe) / (T.trava - T.feixe)), some = 1 - s3(0.3, 0.7, s < 0 ? 0 : s / SAIDA);
    const feixe = [mistura(largF * 0.7, px, recolhe), py, f.fio * largF, t < T.desliga + 0.11 ? 0 : t < T.trava ? mistura(2.4, 0.045, recolhe) : (1.9 + 3 * golpe) * some];
    // depois da trava a luz toda entra na letra: o fio se recolhe da esquerda até o acento, e em repouso só há o que sai dele
    const cauda = mistura(-largF * 0.7 - 1, px + 1.6, Math.pow(s3(T.trava + 0.25, T.enter + 0.1, t), 1.4));
    const pulso = [mistura(-largF * 0.62, px, Math.pow(corre, 1.7)), largF * 0.13, corre > 0 && corre < 1 ? 1.2 + 1.8 * corre : 0];
    // o leque: sete barras que saem do acento uma a uma, no plano que a câmera em repouso vê de frente. Na saída ele se abre em volta da
    // câmera, e as sete voltam a ser uma luz só
    const altR = 6 * rad, meioF = Math.tan(6.5 * rad), distR = largF / aspecto / (2 * meioF), E = [-px, yF + Math.sin(altR) * distR - py, Math.cos(altR) * distR], nE = Math.hypot(...E); E.forEach((x, i) => { E[i] = x / nE; });
    const nX = Math.hypot(E[2], E[0]), lequeX = [E[2] / nX, 0, -E[0] / nX], lequeY = [E[1] * lequeX[2] - E[2] * lequeX[1], E[2] * lequeX[0] - E[0] * lequeX[2], E[0] * lequeX[1] - E[1] * lequeX[0]];
    const larguras = s3(0, 0.4, s < 0 ? 0 : s / SAIDA), branco = branca, leque = [mistura(f.leque[0], -180, larguras) * rad, mistura(f.leque[1], 180, larguras) * rad, t < T.trava ? 0 : (t - T.trava) / PASSO, t < T.trava ? 0 : 1 + 0.9 * golpe + 12 * branco];

    // a TV. A altura do fio: a do acento no quadro de repouso, quando ela liga, e a do acento agora, quando ela desliga. Antes de ligar, fora da tela
    const e3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], naTela = (c, fr3, ci, m) => { const d = [px - c[0], py - c[1], -c[2]]; return 0.5 + (0.5 * e3(d, ci)) / e3(d, fr3) / m; };
    const repouso = [0, yF + Math.sin(altR) * distR, Math.cos(altR) * distR], altura0 = naTela(repouso, [0, -Math.sin(altR), -Math.cos(altR)], [0, Math.cos(altR), -Math.sin(altR)], meioF);
    // a carta no chão, da fração da tela para a distância da parede: no quadro de repouso, do pé da parede até a borda de baixo
    const pe = (-repouso[1] * Math.cos(altR) + repouso[2] * Math.sin(altR)) / (repouso[1] * Math.sin(altR) + repouso[2] * Math.cos(altR)) / meioF;
    const cabe = f.livre ? limita(((1 - 2 * (f.livre - 0.016) - pe) / (-1 - pe)) / f.chao[2]) : 1, chao = f.chao.map((c) => { const x = c * cabe; const y = mistura(pe, -1, x) * meioF, dy = -Math.sin(altR) + Math.cos(altR) * y; return repouso[2] + ((Math.cos(altR) + Math.sin(altR) * y) * repouso[1]) / dy; });
    const ligando = t < T.quase, achata = 1 - s3(T.desliga, T.desliga + 0.12, t), naTv = t < T.desliga + 0.13;
    const fio = ligando ? [t < T.liga ? -9 : altura0, Math.max(0.003, s3(T.liga + 0.05, T.liga + 0.19, t)), 0.0019, t < T.liga ? 0 : 2 * (1 - s3(T.liga + 0.09, T.liga + 0.24, t))] : [naTela(cam, frente, cima, Math.tan((fov * rad) / 2)), naTv ? Math.max(0.003, achata) : 1, 0.0019, 2 * s3(T.desliga + 0.05, T.desliga + 0.11, t) * (1 - s3(T.desliga + 0.12, T.desliga + 0.15, t))];
    // a carta: entra em preto e branco, porque a cor só trava depois, e sai rolando. O quadro seguinte já é a luz vermelha, e entre os dois passa o intervalo
    const u = limita((t - T.solta) / (T.vermelha - T.solta)), chega = 1 - s3(T.liga + 0.1, T.liga + 0.3, t), naCarta = t < T.vermelha, foge = s3(0.1, 0.75, u) * (naCarta ? 1 : cai(T.vermelha, 0.05, t));
    const rola = [naCarta ? 1.087 * u * u : 0, naCarta ? 1 : 0], canhoes = [1, 1 - s3(0.45, 0.65, u), 1 - s3(0.2, 0.4, u), 0.09 * foge + 0.03 * chega * naCarta], solta = [0.012 * u, 0, -0.012 * u, s3(T.liga + 0.17, T.liga + 0.2, t)];
    const linhas = naCarta ? 0.3 : naTv ? 0.24 : 0.09 * s3(T.trava + 0.5, T.enter, t) * some, falta = s3(T.folego, T.folego + 0.3, t) * (1 - s3(T.quase, T.quase + 0.2, t));
    const chuvisco = t < T.liga || !naTv ? 0 : naCarta ? 0.035 + 0.5 * chega + 0.06 * foge : 0.028 + 0.05 * falta;
    const tv = [linhas, chuvisco, naTv ? 0.0006 + 0.02 * chega * naCarta + 0.006 * foge + 0.03 * s3(T.desliga - 0.06, T.desliga + 0.08, t) : 0, naTv ? 0.35 : 0];
    const vidro = [naTv ? 0.03 * achata : 0, naTv ? achata : 0, naTv ? 0.9 : 0, naTv ? 0.006 : 0.016];
    const espera = s > SAIDA ? 1 - Math.exp((SAIDA - s) / 0.4) : 0;
    return {
      t: v, cam, frente, direita, cima, avanco, fov, lamp, juntas, obt, pot, pleno, alcance, onda, borda: 0.03 * s3(0.3, 0.7, abre), quina, franja, clarao, espera, apaga, nevoa: 0.14, plano: mistura(f.plano, dist, s3(4.6, T.quase, t)),
      grao: 3.2 - 1.7 * s3(T.quase - 0.8, T.quase, t), halo: 0.1 + 0.1 * golpe - 0.045 * assenta + 0.3 * abre, acento,
      barras: 1 - fora, canhao, prisma: [px, py, 0], lequeX, lequeY, leque, branco, chao, feixe, pulso, vidro, tv, fio, canhoes, solta, rola, cauda, janela: s5(T.solta + 0.1, T.vermelha + 0.25, t),
    };
  }

  raiz.Abertura = { criarCena, roteiro, TEMPOS, PASSO, SAIDA, ESFRIA, FORMATOS };
  if (typeof WorkerGlobalScope === 'undefined') return; // numa página, só o kit de quadros usa este arquivo

  // ----------------------------------------------------------------------------------------------------------------- o worker
  // Recebe do script do head: comecar. De local-abertura.js: valendo, tamanho, oculta, pular, sair, abrir, rever.
  // Devolve: inicio, desliga, trava, enter, claro, cheio, fim, caiu, e as respostas saltou, reviu e saiu. desliga e as três dão ao som a hora certa.
  // Cada nível de qualidade tem um teto de pixels para o quadro e outro para a névoa, que é o que pesa.
  const NIVEIS = [
    { quadro: 3.0e6, nevoa: 3.6e5, passos: 44, graos: 1500 }, { quadro: 2.1e6, nevoa: 2.4e5, passos: 36, graos: 1100 }, { quadro: 1.3e6, nevoa: 1.6e5, passos: 30, graos: 800 },
    { quadro: 8e5, nevoa: 1e5, passos: 24, graos: 500 }, { quadro: 4.5e5, nevoa: 6e4, passos: 18, graos: 300 },
  ];
  const ALVO_MS = 12, TETO_MS = 40; // por quadro: até onde o nível serve; acima do teto, nem o menor serve e a versão em CSS assume
  const SALTO = TEMPOS.feixe - 0.075; // quem pula cai no escuro, um instante antes de o pulso entrar: é onde começa a segunda parte da trilha
  const REPOUSO = TEMPOS.enter + SOSSEGA[1]; // daqui em diante nada se mexe, e o laço para
  const avisar = (tipo, mais) => raiz.postMessage(Object.assign({ tipo, quando: performance.timeOrigin + performance.now() }, mais));
  let tela, gl, cena, formato, nivel = 0, largura = 0, altura = 0, provada = 0, livre = 0; // livre: onde o ENTRAR começa, em fração da altura; provada: a área em que o nível foi escolhido
  let t = 0, s = -1, sentido = 1, firme = false, apaga = -1, ate = 0; // ate: até onde a lâmpada pode esfriar; 0, ainda não pode
  let pronta = false, valendo = false, oculta = false, rodando = false, acabou = false, ultimo = 0, feitos = {}, vigia = 0;
  const medidas = { nivel: 0, prova: [], custos: [], intervalos: [], saida: [] };

  const qual = () => (largura / altura < 0.9 ? 'alta' : 'larga');
  async function mascaraDe(nome) { const r = await fetch('/assets/img/site/abertura-' + nome + '.webp', { priority: 'high' }); if (!r.ok) throw new Error('máscara ' + r.status); return createImageBitmap(await r.blob()); }
  const formatoDe = (nome) => { const f = Object.assign({ nome }, FORMATOS[nome]); if (f.livre && livre) f.livre = livre; return f; };
  function ajustar() {
    const n = NIVEIS[nivel], px = largura * altura, k = 4 / Math.ceil(4 * Math.max(1, Math.sqrt(px / n.quadro)) - 0.01), v = Math.min(0.5, Math.sqrt(n.nevoa / px));
    // a escala é sempre 4/n: o período das linhas de varredura, de 4, 6 ou 8 pixels do canvas, cai em pixels inteiros da tela a cada uma ou duas
    // linhas, e o desenho delas se repete igual
    tela.width = Math.max(1, Math.round(largura * k)); tela.height = Math.max(1, Math.round(altura * k));
    cena.tamanho(tela.width, tela.height, Math.max(1, Math.ceil(largura * v)), Math.max(1, Math.ceil(altura * v))); medidas.nivel = nivel;
  }
  const pintar = (a, b, c) => cena.desenhar(roteiro(a, b, c, formato, cena.nome, largura / altura), NIVEIS[nivel].passos, NIVEIS[nivel].graos);
  const agoraMesmo = () => pintar(t, s, Math.min(1, Math.max(0, apaga)));
  // Quanto custa um quadro: ler um pixel obriga a placa a terminar
  function custo(desenha) { const px = new Uint8Array(4), a = performance.now(); desenha(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return performance.now() - a; }
  // Desenha um quadro pesado, o das três luzes separadas, e desce de nível até caber. Devolve quanto ele custou
  const pesado = () => pintar(4.25, -1, 0);
  function caber() {
    for (;;) {
      ajustar(); custo(pesado); // o primeiro só acorda a placa
      const ms = Math.min(custo(pesado), custo(pesado), custo(pesado)); medidas.prova.push([nivel, +ms.toFixed(1)]); provada = largura * altura;
      if (ms <= ALVO_MS || nivel === NIVEIS.length - 1) return ms;
      nivel = Math.min(NIVEIS.length - 1, nivel + (ms > ALVO_MS * 2.6 ? 2 : 1));
    }
  }
  // Antes de começar, com a tela ainda preta
  function provar() {
    try { const ms = caber(); if (ms > TETO_MS) throw new Error('lenta: ' + ms.toFixed(0) + ' ms por quadro'); }
    finally { cena.corte(); pintar(0, -1, 0); cena.corte(); } // o canvas volta ao preto na mesma tarefa: numa aba de fundo, é este quadro que aparece primeiro
  }
  // Se os quadros passam a atrasar, mede o custo de um e só então desce um nível: num navegador que segura tudo a 30 quadros por
  // segundo (economia de energia, tela lenta), a placa está folgada, e descer só estragaria a imagem
  function vigiar() {
    const u = medidas.intervalos; if (u.length - vigia < 45 || s >= 0 || t > TEMPOS.enter + 3 || nivel === NIVEIS.length - 1) return;
    if (u.slice(-45).filter((x) => x > 26).length <= 20) return;
    vigia = u.length; const ms = custo(agoraMesmo); medidas.custos.push([nivel, +ms.toFixed(1)]);
    if (ms > 16) { nivel++; ajustar(); }
  }

  const marcar = (nome) => { if (!feitos[nome]) { feitos[nome] = true; avisar(nome, nome === 'inicio' || nome === 'fim' ? { medidas } : undefined); } };
  function acordar() { if (rodando || acabou || oculta || !pronta || !valendo) return; rodando = true; ultimo = 0; raiz.requestAnimationFrame(quadro); }
  function quadro(agora) {
    if (acabou || oculta || (s < 0 && t >= REPOUSO)) { rodando = false; return; } // o último quadro fica na tela; quem precisar chama acordar
    raiz.requestAnimationFrame(quadro);
    const ms = ultimo ? agora - ultimo : 0;
    if (ms && s < 0 && t > TEMPOS.enter + 3 && ms < 30) return; // em repouso a luz quase não muda: 30 quadros por segundo bastam em qualquer tela
    if (ms && medidas.intervalos.length < 1800) medidas.intervalos.push(Math.round(ms * 10) / 10);
    if (ms && s >= 0) medidas.saida.push(Math.round(ms * 10) / 10);
    const passo = Math.min(0.1, ms / 1000); ultimo = agora; t += passo; // aba escondida não conta: o relógio só anda com a cena à vista
    if (s >= 0) { s += passo * sentido; if (s < 0) { s = -1; sentido = 1; } else if (!firme && s > SEGURA) s = SEGURA; }
    if (s >= SAIDA && ate) apaga = apaga < 0 ? 0 : Math.max(apaga, Math.min(ate, apaga + passo / ESFRIA));
    vigiar(); // antes de pintar, porque mudar o tamanho apaga o canvas
    agoraMesmo();
    marcar('inicio');
    if (t >= TEMPOS.desliga && !feitos.desliga) { feitos.desliga = true; avisar('desliga', { t }); }
    if (t >= TEMPOS.trava) marcar('trava');
    if (t >= TEMPOS.enter) marcar('enter');
    if (s >= CLARO) marcar('claro');
    if (s >= SAIDA) marcar('cheio');
    if (apaga >= 1) { acabou = true; marcar('fim'); }
  }

  const ordens = {
    async comecar(m) {
      tela = m.tela; largura = m.largura; altura = m.altura; nivel = m.nivel || 0;
      let nome = qual(); const pedida = mascaraDe(nome); pedida.catch(() => {});
      const marco = (n) => { (medidas.etapas = medidas.etapas || {})[n] = Math.round(performance.now()); }; marco('chegou');
      gl = tela.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true });
      if (!gl) throw new Error('sem WebGL2');
      tela.addEventListener('webglcontextlost', () => { if (!acabou) { acabou = true; avisar('caiu', { motivo: 'contexto perdido' }); } });
      let imagem = await pedida; while (qual() !== nome) { nome = qual(); imagem = await mascaraDe(nome); } // a tela girou enquanto a máscara baixava
      marco('mascara'); formato = formatoDe(nome); cena = criarCena(gl, imagem, formato.meiaLargura); marco('compilou');
      provar(); marco('provou'); pronta = true; acordar();
    },
    async valendo(m) { valendo = true; oculta = !!m.oculta; if (m.largura !== largura || m.altura !== altura) await ordens.tamanho(m); else { livre = m.livre || 0; if (formato) formato = formatoDe(formato.nome); } acordar(); },
    async tamanho(m) {
      largura = m.largura; altura = m.altura; livre = m.livre || 0; if (!cena) return;
      const nome = qual();
      if (nome !== formato.nome) { const imagem = await mascaraDe(nome); if (qual() !== nome) return; cena.trocar(imagem, FORMATOS[nome].meiaLargura); }
      formato = formatoDe(nome);
      if (feitos.inicio && s < 0 && largura * altura > provada * 1.5) { caber(); cena.corte(); } else ajustar(); // a janela cresceu muito: o nível de antes pode não servir mais
      if (feitos.inicio && !acabou) agoraMesmo(); // já, e também com a cena parada: sem isso o canvas ficaria preto
    },
    oculta(m) { oculta = m.sim; acordar(); },
    pular() { if (s < 0 && t < SALTO) { t = SALTO; feitos.desliga = true; if (cena) cena.corte(); avisar('saltou', { t: SALTO }); } },
    sair(m) {
      if (m.sim) { if (s < 0) s = 0; sentido = 1; firme = m.firme; if (firme) avisar('saiu', { falta: SAIDA - s }); } else if (s >= 0 && !firme) sentido = -1;
      acordar();
    },
    abrir(m) { ate = m.ate || 1; acordar(); },
    rever() { if (s >= 0) return; t = 0; feitos.enter = feitos.trava = feitos.desliga = false; medidas.intervalos.length = vigia = 0; if (cena) cena.corte(); avisar('reviu'); acordar(); },
    medidas() { avisar('medidas', { medidas }); },
  };
  raiz.onmessage = (e) => { Promise.resolve().then(() => ordens[e.data.tipo](e.data)).catch((erro) => { acabou = true; avisar('caiu', { motivo: String((erro && erro.message) || erro).slice(0, 400) }); }); };
})(self);
