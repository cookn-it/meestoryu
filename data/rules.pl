% MeeStory U - rules.pl
% E can edit these rules. The desktop app copies this file to its data folder on first run
% (Settings shows where) and reads THAT copy, so your edits survive updates.
% Facts like language/1, family/2, spoken_in/2 and script/2 are made by the app itself
% ("auto-made facts") - do not write them here. From MeeStory U v02 also (from the datasets):
%   glottocode(Lang, Code), glottolog_family(Lang, 'Afro-Asiatic'), word_count(Lang, N),
%   dataset(Id), dataset_rows(Id, N).
% From MeeStory U v04 the haplogroup trees are auto-made too (do not write them here either).
% A branch is y('D-M174') (YFull Y tree) or mt('H1') (PhyloTree mtDNA tree):
%   parent(Child, Parent), descends_from(Branch, Ancestor), depth(Branch, D), haplogroup(Branch).
%   Example: descends_from(y('D-M64.1'), y('D')).   depth(mt('L3'), D).
% From MeeStory U v17 the language tree is auto-made too: daughter_of(spanish, latin),
%   language_line(spanish, 'Romance'), comes_from(Lang, Ancestor) (any number of steps back).
%
% Honest research: a rule only says what the facts allow. Two languages sharing a family
% is a fact from the sources; a shared word is NOT proof of a link.

:- use_module(library(lists)).

% Two different languages in the same language family.
same_family(A, B) :-
    family(A, F), family(B, F), A \== B.

% Two different languages spoken in the same country.
same_country(A, B) :-
    spoken_in(A, C), spoken_in(B, C), A \== B.

% Languages written in a given script.
written_in(Lang, Script) :-
    script(Lang, Script).

% All languages of a family, as a list.
family_members(F, Langs) :-
    findall(L, family(L, F), Langs).

% ==== MeeStory U v06: sound rules ====
% (MeeStory U v06 adds this part to your rules.pl by itself if it is missing. Edit it on the Words page ->
%  Sound rules, or here. Your rules are YOUR ideas to test, not facts - the app checks them against chance.)
%
% sound_rule(LangA, LangB, SoundA, SoundB): in words you think go together, SoundA in LangA lines up with SoundB in LangB.
% Sounds have plain names: p b f v t d s z k g q kh gh sh zh ch j ts dz kp gb m n ny ng r l w y h hh
%   glottal (the catch in uh-oh, Hebrew aleph) ayin (Hebrew ayin) th dh bb dd kk gg (Hausa hooked letters) ...
% The two examples below are only there to show the form - change them or delete them.
:- dynamic(sound_rule/4).
sound_rule(hebrew, japanese, k, k).
sound_rule(hebrew, japanese, sh, s).

% corresponds(LangA, SoundA, LangB, SoundB): a sound rule read either way round.
corresponds(A, X, B, Y) :- sound_rule(A, B, X, Y).
corresponds(A, X, B, Y) :- sound_rule(B, A, Y, X).

% loose_match: a rule, or two sounds of the same Dolgopolsky class (sound_class/2 is auto-made by the app).
loose_match(A, X, B, Y) :- corresponds(A, X, B, Y).
loose_match(_, X, _, Y) :- sound_class(X, C), sound_class(Y, C).
