export type PromptStructure = {
  subject: string;
  appearance: string;
  action: string;
  scene: string;
  composition: string;
  lighting: string;
  style: string;
  constraints: string;
  subjectMotion: string;
  environmentMotion: string;
  cameraMotion: string;
  timing: string;
  openingFrame: string;
  endingFrame: string;
};

export type ImagePromptStructure = {
  useCase: string;
  assetType: string;
  primaryRequest: string;
  inputImages: string;
  sceneBackdrop: string;
  subject: string;
  styleMedium: string;
  compositionFraming: string;
  lightingMood: string;
  colorPalette: string;
  materialsTextures: string;
  textVerbatim: string;
  constraints: string;
  avoid: string;
  suggestion: string;
};

export function emptyPromptStructure(): PromptStructure {
  return {
    subject: "",
    appearance: "",
    action: "",
    scene: "",
    composition: "",
    lighting: "",
    style: "",
    constraints: "",
    subjectMotion: "",
    environmentMotion: "",
    cameraMotion: "",
    timing: "",
    openingFrame: "",
    endingFrame: "",
  };
}

export function emptyImagePromptStructure(): ImagePromptStructure {
  return {
    useCase: "",
    assetType: "",
    primaryRequest: "",
    inputImages: "",
    sceneBackdrop: "",
    subject: "",
    styleMedium: "",
    compositionFraming: "",
    lightingMood: "",
    colorPalette: "",
    materialsTextures: "",
    textVerbatim: "",
    constraints: "",
    avoid: "",
    suggestion: "",
  };
}
