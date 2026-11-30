---
"@cosyte/ihe": patch
---

`parseIhe` now reads IHE cross-community exchange messages: the XML tree as written, the SOAP envelope and its WS-Addressing action, and the message in the body, recognized as one of nine `IHE_MESSAGE_KINDS` from ITI-55, ITI-38, ITI-39 and ITI-41.

The placeholder segment grammar is gone, with its two warning codes. Thirteen XML and SOAP warning codes take their place and nine fatal codes are added, a position is an offset, a line and a column, a document type declaration is refused, and a profile names the warnings a sender is known to produce, which `partitionIheWarnings` splits off.
