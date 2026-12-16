import '@fontsource/press-start-2p/latin-400.css';
import '@fontsource/pixelify-sans/latin-400.css';
import '@fontsource/pixelify-sans/latin-700.css';
import './ui/pixel.css';
import { Explorer } from './app/explorer';
import { ResumeView } from './ui/resume';

function supportsWebGL2(): boolean {
  const gl = document.createElement('canvas').getContext('webgl2');
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return gl !== null;
}

const resume = new ResumeView(document.getElementById('resume')!, document.getElementById('app')!);

if (supportsWebGL2()) {
  new Explorer(resume);
} else {
  document.documentElement.classList.add('no-webgl');
  resume.openAsPage();
}
