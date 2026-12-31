const INSIDE = /^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|0\.|\[)|\.(local|internal|lan|home|localhost)\.?$|^[^.]+\.?$/i;
export const isInside = (hostname)=>INSIDE.test(hostname);
