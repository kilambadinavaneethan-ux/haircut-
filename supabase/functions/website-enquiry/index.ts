import { handleEnquiry } from './handler.ts';

Deno.serve(request => handleEnquiry(request, key => Deno.env.get(key)));
