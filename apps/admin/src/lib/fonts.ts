import { Archivo, Noto_Kufi_Arabic, Noto_Sans_Arabic, Noto_Sans_Hebrew } from "next/font/google";

/*
 * One family per script, all with a width axis where the script has one (docs/design.md):
 * Archivo for Latin text and for every figure, Noto Kufi Arabic for Arabic headlines, Noto Sans
 * Arabic for Arabic text, Noto Sans Hebrew for Hebrew. Self-hosted at build time; a browser only
 * downloads the faces the page's language uses.
 */
const archivo = Archivo({ display: "swap", subsets: ["latin", "latin-ext"], axes: ["wdth"], variable: "--f-archivo" });
const kufi = Noto_Kufi_Arabic({ display: "swap", preload: false, subsets: ["arabic"], variable: "--f-kufi" });
const arabic = Noto_Sans_Arabic({ display: "swap", preload: false, subsets: ["arabic"], axes: ["wdth"], variable: "--f-arabic" });
const hebrew = Noto_Sans_Hebrew({ display: "swap", preload: false, subsets: ["hebrew"], axes: ["wdth"], variable: "--f-hebrew" });

export const fontVariables = [archivo.variable, kufi.variable, arabic.variable, hebrew.variable].join(" ");
