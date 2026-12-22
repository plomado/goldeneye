#include <Carbon/Carbon.h>
#include "Channel.h"

static void (*on_key)(int);
static EventHotKeyRef refs[3];
static int current = -1;
static const UInt32 ge_modifiers = cmdKey | controlKey | optionKey;
static const UInt32 options[] = { kVK_ANSI_G, kVK_ANSI_J, kVK_ANSI_K, kVK_ANSI_F };

// Check remapped symbolic shortcuts too. Never write macOS shortcut preferences.
static int ge_available(UInt32 code) {
    CFArrayRef keys = NULL;
    if (CopySymbolicHotKeys(&keys) != noErr || !keys) return 0;
    int ok = 1;
    for (CFIndex i=0; i<CFArrayGetCount(keys); i++) {
        CFDictionaryRef entry = CFArrayGetValueAtIndex(keys,i);
        CFBooleanRef enabled = CFDictionaryGetValue(entry,kHISymbolicHotKeyEnabled);
        if (!enabled || !CFBooleanGetValue(enabled)) continue;
        CFNumberRef k = CFDictionaryGetValue(entry,kHISymbolicHotKeyCode);
        CFNumberRef m = CFDictionaryGetValue(entry,kHISymbolicHotKeyModifiers);
        int key,flags;
        if (k && m && CFNumberGetValue(k,kCFNumberIntType,&key) &&
            CFNumberGetValue(m,kCFNumberIntType,&flags) && (UInt32)key == code &&
            (flags & (cmdKey | controlKey | optionKey | shiftKey)) == ge_modifiers) {
            ok=0;
            break;
        }
    }
    CFRelease(keys);
    return ok;
}

static OSStatus pressed(EventHandlerCallRef next,EventRef event,void *context) {
    (void)next; (void)context;
    EventHotKeyID key;
    if(GetEventParameter(event,kEventParamDirectObject,typeEventHotKeyID,NULL,
                         sizeof(key),NULL,&key)!=noErr || key.signature!=0x47455945)
        return eventNotHandledErr;
    if (key.id>=100) {
        if (current<0 || key.id != (UInt32)(100+current)) return eventNotHandledErr;
        if (!ge_available(options[current])) {
            UnregisterEventHotKey(refs[1]);
            refs[1]=NULL;
            current=-1;
            on_key(-1);
            return eventNotHandledErr;
        }
        on_key(1);
    } else on_key((int)key.id);
    return noErr;
}

int ge_summon(int index) {
    if(index<0 || (size_t)index>=sizeof(options)/sizeof(options[0]) || !ge_available(options[index])) return 0;
    if(index==current) return 1;
    EventHotKeyRef candidate=NULL;
    EventHotKeyID id={0x47455945,(UInt32)(100+index)};
    if(RegisterEventHotKey(options[index],ge_modifiers,id,GetApplicationEventTarget(),0,&candidate)!=noErr) return 0;
    if(refs[1] && UnregisterEventHotKey(refs[1])!=noErr) {
        UnregisterEventHotKey(candidate);
        return 0;
    }
    refs[1]=candidate;
    current=index;
    return 1;
}

int ge_keys(void (*callback)(int)) {
    on_key=callback;
    EventTypeSpec spec={kEventClassKeyboard,kEventHotKeyPressed};
    if(InstallApplicationEventHandler(pressed,1,&spec,NULL,NULL)!=noErr) return 7;
    int failed=0;
    for(int i=0;i<3;i+=2) {
        EventHotKeyID id={0x47455945,(UInt32)i};
        UInt32 code = i==2 ? kVK_ANSI_R : kVK_ANSI_W;
        if(!ge_available(code) || RegisterEventHotKey(code,ge_modifiers,id,
                              GetApplicationEventTarget(),0,&refs[i])!=noErr) failed|=1<<i;
    }
    return failed;
}
