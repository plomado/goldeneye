#ifndef GE_FRAME_H
#define GE_FRAME_H
typedef struct {double x,y,width,height;} GEFrame;
static inline GEFrame ge_frame(double x,double y,double width,double height,int level,int wide) {
    double w=level==0?52:level==1?64:64+(wide?430:316)+250*(level-2);
    while(level>2 && w>width){ w-=250;level--; }
    if(w>width) w=width;
    double h=level==0 && height>56?56:height;
    GEFrame result={x+width-w,y+(height-h)/2,w,h};
    return result;
}
#endif
