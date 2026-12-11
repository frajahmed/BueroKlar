export function roundMoney(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function grossFromNet(net, vatRate) {
  return roundMoney(net * (1 + vatRate / 100));
}

export function netFromGross(gross, vatRate) {
  return roundMoney(gross / (1 + vatRate / 100));
}
