import React from 'react'

const paths={
  star:'M10 2c0 6-2 8-8 8 6 0 8 2 8 8 0-6 2-8 8-8-6 0-8-2-8-8ZM19 15v7m-3.5-3.5h7',
  person:'M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  pin:'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  clock:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 6v6l4 2',
  shield:'M12 2 21 6v5c0 6-6 10-9 11-3-1-9-5-9-11V6zM8 12l3 3 5-6',
  file:'M5 3h10l5 5v13H5zM14 3v6h6M8 13h8M8 17h6',
  arrow:'M3 12h17m-7-7 7 7-7 7',
  back:'M21 12H4m7-7-7 7 7 7',
  chat:'M3 12a9 9 0 1 1 5 8l-5 1 1-5zM8 12h.2M12 12h.2M16 12h.2',
  headset:'M3 13v-2a9 9 0 0 1 18 0v7l-4 3h-4M3 12h4v6H4l-1-1zM21 12h-4v6h4',
  check:'M4 12l5 5L20 6',mic:'M15 5v7a3 3 0 1 1-6 0V5a3 3 0 0 1 6 0M5 10v2a7 7 0 0 0 14 0v-2M12 19v3',
  send:'M12 20V4M5 11l7-7 7 7',
  call:'M7 3H4C1 6 4 13 8 17s11 6 13 3v-4l-5-2-3 2-5-5 2-3z',
  edit:'M15 5l4 4M4 20l4-1L21 6l-3-3L5 16z',
  down:'M12 2v13m-5-5 5 5 5-5M3 15v6h18v-6',
  navigation:'M3 11l18-8-8 18-2-8z',
  close:'M5 5l14 14M19 5 5 19',map:'M2 6l6-3 8 3 6-3v15l-6 3-8-3-6 3zM8 3v15M16 6v15',
  right:'M9 5l7 7-7 7'
}
export function Icon({name,size=19}){
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]}/></svg>
}

// A self-contained illustration. All coordinates are original; no map or brand assets.
export function Rider(){
 return <svg className="rider" aria-hidden="true" viewBox="0 0 230 181">
 <circle cx="159" cy="76" r="65" fill="#ddf790"/>
 <path d="M11 116Q41 53 87 81T188 73T242 81V167H28Z" fill="#bfe8d8"/>
 <path d="M33 136V96h19V80h12v53h4v-27h15v-9h14v30h50V98h17V80h20V61h15v68h4V95h23v55H33" fill="#90cfbf"/>
 <path d="M49 90h6m19 23h5m99-22v8m12-25v13M10 129h30m-13-7h9M178 43h21m-6 4h12" stroke="white" strokeWidth="3" strokeLinecap="round"/>
 <ellipse cx="118" cy="159" rx="94" ry="6" fill="#338e7b" opacity=".24"/>
 <g fill="#133f45">
 {[69,171].map(x=><g key={x}><circle cx={x} cy="139" r="21"/><circle cx={x} cy="139" r="13" fill="#f1f6ec"/><circle cx={x} cy="139" r="7" fill="#82b3aa"/></g>)}
 </g>
 <g stroke="#123f43" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round">
 <path d="M151 96l19 43m-10-30-9-27h-9" strokeWidth="5"/>
 <path fill="#16aa88" d="M45 136q1-24 19-25h34l15 21h20l13-26-5-14 16-3q14 13 4 31l-18 22H91l-6-6z"/>
 <path fill="#fffbe4" d="M156 93q19-12 20 2l-10 5z"/>
 <path fill="#017865" d="M48 136h44l9-11-16-6-23 1z" strokeWidth="2"/>
 <path fill="#1a4242" d="M65 105h40l4 9H62Z"/>
 <path fill="#ffe36e" d="M34 77h40l-3 32H31z"/>
 <path fill="#ffbf56" d="M34 82h40l-1 5H33z" strokeWidth="2"/>
 <path fill="#23474c" d="M89 93l34-3 11 11-13 25-13-2 8-17-26-2q-10-4-1-12Z"/>
 <path fill="#fffdea" d="M108 122l15 2 9 4-2 6h-26z"/>
 <path fill="#0ca381" d="M81 95q-4-26 19-41l14 3 8 22-15 20Z"/>
 <path fill="#ffd6a8" d="M103 45l8 16 11 2q8-1 7-11l3-3-6-14Z"/>
 <path fill="#143f44" d="M103 41l14 1-5 13-9-3z"/>
 <path fill="#ffe579" d="M96 47q-5-22 14-23 17-1 20 14l6 3-1 2-38 6Z"/>
 <path d="M102 38l7-3" stroke="white"/>
 <path fill="#ffe1b6" d="M134 78l16-2 2 8-16 4z"/>
 <path fill="#19b490" d="M102 69l15 15q5 5 12 4l11-1-1-11-12 1-13-15"/>
 <path fill="#13b795" d="M152 128q11-19 32-11l7 7q-17-6-30 7z"/>
 <path d="M125 47v1M154 85l-2-17 7-3"/>
 </g>
 <path d="M20 93H5m20 7H14m40-4 5-4h-7l-5 6h6l-2 5 11-8zM83 67l9-9" fill="white" stroke="white" strokeWidth="2" strokeLinecap="round"/>
 <path d="M80 59l-17-4m20-2-13-9" stroke="#13957d" strokeWidth="4" strokeLinecap="round"/>
 </svg>
}
