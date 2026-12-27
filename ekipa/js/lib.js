/* Preact + htm (gostimo sami, vendor/). Vse vrednosti gredo v DOM prek htm predloge kot besedilo ali atribut - nikoli innerHTML. */
import { h, render, Fragment } from "/vendor/preact-10.29.8.module.js";
import { useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback } from "/vendor/preact-hooks-10.29.8.module.js";
import htm from "/vendor/htm-3.1.1.module.js";

export const html = htm.bind(h);
export { h, render, Fragment, useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback };
