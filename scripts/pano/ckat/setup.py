# Shared scene set-up for the "c kat" renders: light, sky, engine.
import bpy,math,json,sys,os,numpy as np
from mathutils import Vector
X,Y,W,FLOOR=1355.7,-653.4,848.5,232.283
def model(px,py): return Vector((X+(px-250)*W/500,Y-(py-250)*W/500))
def plan(x,y): return (250+(x-X)*500/W,250-(y-Y)*500/W)
sc=bpy.context.scene
def engine(samples,w,h,look="AgX - Medium High Contrast",exposure=0.0):
    sc.render.engine="CYCLES"
    pr=bpy.context.preferences.addons["cycles"].preferences; pr.compute_device_type="METAL"; pr.get_devices()
    for d in pr.devices: d.use=d.type=="METAL"
    c=sc.cycles; c.device="GPU"; c.samples=samples; c.use_adaptive_sampling=True; c.adaptive_threshold=.03
    c.use_denoising=True; c.denoiser="OPENIMAGEDENOISE"
    try: c.denoising_use_gpu=True
    except Exception: pass
    c.max_bounces=7; c.diffuse_bounces=4; c.glossy_bounces=3; c.transmission_bounces=6; c.transparent_max_bounces=12
    c.sample_clamp_indirect=6; c.caustics_reflective=c.caustics_refractive=False
    sc.render.use_persistent_data=True
    sc.view_settings.view_transform="AgX"
    try: sc.view_settings.look=look
    except TypeError: pass
    sc.view_settings.exposure=exposure
    sc.render.resolution_x,sc.render.resolution_y=w,h; sc.render.resolution_percentage=100
