"use client";

import { useEffect, useRef, useState } from "react";
import { imagemGrande, modelo3d } from "@/lib/trofeus";

/**
 * Troféu em 3D para girar com o dedo.
 *
 * three.js direto, e não o <model-viewer>: os .glb estão comprimidos com
 * meshopt (46 MB → 9 MB) e o model-viewer busca o decodificador num CDN, que a
 * CSP barra calada. Aqui o decodificador vem no próprio pacote do three.
 *
 * Enquanto o modelo baixa, a imagem grande fica no lugar — e fica de vez se o
 * aparelho não tiver WebGL.
 */
export function Trofeu3D({ id, nome }: { id: string; nome: string }) {
  const caixaRef = useRef<HTMLDivElement>(null);
  const [pronto, setPronto] = useState(false);

  useEffect(() => {
    const caixa = caixaRef.current;
    if (!caixa) return;
    let vivo = true;
    let limpar = () => {};

    (async () => {
      const THREE = await import("three");
      const [{ GLTFLoader }, { OrbitControls }, { RoomEnvironment }, { MeshoptDecoder }] = await Promise.all([
        import("three/addons/loaders/GLTFLoader.js"),
        import("three/addons/controls/OrbitControls.js"),
        import("three/addons/environments/RoomEnvironment.js"),
        import("three/addons/libs/meshopt_decoder.module.js"),
      ]);
      if (!vivo) return;

      let renderer: InstanceType<typeof THREE.WebGLRenderer>;
      try {
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      } catch {
        return; // sem WebGL: fica a imagem
      }
      const largura = () => caixa.clientWidth;
      const altura = () => caixa.clientHeight;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.setSize(largura(), altura());
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      Object.assign(renderer.domElement.style, { position: "absolute", inset: "0", touchAction: "none" });
      renderer.domElement.setAttribute("aria-hidden", "true");

      const cena = new THREE.Scene();
      const pmrem = new THREE.PMREMGenerator(renderer);
      const ambiente = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      cena.environment = ambiente;
      const luz = new THREE.DirectionalLight(0xffffff, 1.6);
      luz.position.set(2, 4, 3);
      cena.add(luz);

      const camera = new THREE.PerspectiveCamera(30, largura() / altura(), 0.01, 10);
      const controles = new OrbitControls(camera, renderer.domElement);
      controles.enableDamping = true;
      controles.enablePan = false;
      controles.enableZoom = false;
      controles.minPolarAngle = Math.PI * 0.25;
      controles.maxPolarAngle = Math.PI * 0.6;
      controles.autoRotate = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      controles.autoRotateSpeed = 1.6;

      const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
      let gltf: Awaited<ReturnType<typeof loader.loadAsync>>;
      try {
        gltf = await loader.loadAsync(modelo3d(id));
      } catch {
        renderer.dispose();
        return;
      }
      if (!vivo) { renderer.dispose(); return; }

      // enquadra pelo tamanho real (os modelos estão em metros, 11 a 28 cm)
      const modelo = gltf.scene;
      const caixaB = new THREE.Box3().setFromObject(modelo);
      const centro = caixaB.getCenter(new THREE.Vector3());
      const tam = caixaB.getSize(new THREE.Vector3());
      modelo.position.sub(centro);
      cena.add(modelo);
      const raio = Math.max(tam.x, tam.y, tam.z) * 0.62;
      const dist = raio / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2));
      camera.position.set(dist * 0.35, dist * 0.18, dist);
      camera.near = dist / 100;
      camera.far = dist * 10;
      camera.updateProjectionMatrix();
      controles.target.set(0, 0, 0);
      controles.update();

      caixa.appendChild(renderer.domElement);
      setPronto(true);

      let quadro = 0;
      const desenhar = () => {
        quadro = requestAnimationFrame(desenhar);
        controles.update();
        renderer.render(cena, camera);
      };
      desenhar();

      const aoRedimensionar = new ResizeObserver(() => {
        camera.aspect = largura() / altura();
        camera.updateProjectionMatrix();
        renderer.setSize(largura(), altura());
      });
      aoRedimensionar.observe(caixa);

      limpar = () => {
        cancelAnimationFrame(quadro);
        aoRedimensionar.disconnect();
        controles.dispose();
        modelo.traverse((o) => {
          const malha = o as InstanceType<typeof THREE.Mesh>;
          malha.geometry?.dispose();
          const mats = Array.isArray(malha.material) ? malha.material : malha.material ? [malha.material] : [];
          mats.forEach((m) => m.dispose());
        });
        ambiente.dispose();
        pmrem.dispose();
        renderer.dispose();
        renderer.domElement.remove();
      };
    })();

    return () => {
      vivo = false;
      limpar();
    };
  }, [id]);

  return (
    <div ref={caixaRef} className="relative h-full w-full cursor-grab active:cursor-grabbing">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={imagemGrande(id)}
        alt={nome}
        className={`absolute inset-0 m-auto h-[88%] w-auto object-contain transition-opacity duration-500 ${pronto ? "opacity-0" : "opacity-100"}`}
      />
    </div>
  );
}
