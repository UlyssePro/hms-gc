export type SignatureRandomization = {
  offsetX: number;
  offsetY: number;
  widthFactor: number;
  heightFactor: number;
};

export function getSignatureRandomization(): SignatureRandomization {
  const offsetX = (Math.random() - 0.5) * 2;
  const offsetY = (Math.random() - 0.5) * 1.5;
  const widthFactor = 0.5 + Math.random() * 0.2;
  const heightFactor = 0.5 + Math.random() * 0.2;

  return { offsetX, offsetY, widthFactor, heightFactor };
}
