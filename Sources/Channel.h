#ifndef CHANNEL_H
#define CHANNEL_H
#include "Frame.h"
#include <stdint.h>
int ge_listen(void);
int ge_accept(int listener);
int ge_receive(int fd, void *buffer, int capacity);
int ge_send(int fd, const void *buffer, int count);
void ge_close(int fd);
int ge_summon(int index);
int ge_keys(void (*callback)(int));
#endif
