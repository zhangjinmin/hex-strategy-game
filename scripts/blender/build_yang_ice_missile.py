"""
build_yang_ice_missile.py — Blender 5.3 精雕杨威利「宇宙推进冰块（破女神的首饰专用）」1:1 复刻《Die Neue These》
严格对标用户上传参考图 2 & 图 3：
  1. IceRockBody：长椭球形宇宙冰岩（沿局部 +Z 朝前飞行，长度 ~2.55、直径 ~1.38），多层真实冰川裂缝/棱面/冰脊几何雕琢；
  2. FrontGuidanceHead（朝向 +Z）：暗钢喇叭形引导护罩 + 阶梯凹环 + 双圈炽红光学引导环 + 中央光学雷达球与横梁支架；
  3. RearThrusterCluster（朝向 -Z）：7 联嵌入冰尾的重装推进器舱块（中央主推 + 6 座斜出棱角装甲副推喷口），无缝承接尾部超高速蓝白推进尾焰！

导出：frontend/src/assets/scene/yang_ice_missile.glb
"""

import bpy
import bmesh
import math
import os
from mathutils import Vector, Matrix, noise

OUT_PATH = r"f:\Github\game_maoxiao\hex-strategy-game\frontend\src\assets\scene\yang_ice_missile.glb"

# 1. 清空默认场景
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

def make_mat(name, base_color, metallic=0.1, roughness=0.45, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if emission is not None and emission_strength > 0:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat

mat_ice = make_mat("YangIce_GlacialBody", (0.48, 0.70, 0.96), metallic=0.05, roughness=0.22)
mat_metal_dark = make_mat("YangIce_DarkSteel", (0.14, 0.16, 0.20), metallic=0.72, roughness=0.38)
mat_metal_mid = make_mat("YangIce_ArmoredSteel", (0.28, 0.33, 0.40), metallic=0.68, roughness=0.44)
mat_lens = make_mat("YangIce_SensorLens", (0.06, 0.08, 0.12), metallic=0.35, roughness=0.10)
mat_red_ring = make_mat("YangIce_CrimsonRing", (1.0, 0.28, 0.24), metallic=0.1, roughness=0.18,
                        emission=(1.0, 0.26, 0.22), emission_strength=4.2)
mat_thruster_glow = make_mat("YangIce_ThrusterCore", (0.65, 0.92, 1.0), metallic=0.1, roughness=0.15,
                             emission=(0.45, 0.85, 1.0), emission_strength=5.5)

root = bpy.data.objects.new("YangIceMissileRoot", None)
scene.collection.objects.link(root)

def link_obj(obj):
    scene.collection.objects.link(obj)
    obj.parent = root
    return obj

# ══════════════════════════════════════════════════════════════════════════════
# 2. 宇宙巨型棱面冰岩本体（+Z 朝前，-Z 朝后；多频湍流 + 锐利晶体冰脊雕琢！）
# ══════════════════════════════════════════════════════════════════════════════
bm_ice = bmesh.new()
bmesh.ops.create_icosphere(bm_ice, subdivisions=5, radius=1.0)

for v in bm_ice.verts:
    p = v.co.copy()
    # 沿 Z 轴拉成略前窄后厚、自然不规则的宇宙彗星冰岩造型（匹配图 2 椭圆流线冰块！）
    z = p.z
    r_profile = 0.68 * (1.0 - 0.14 * max(0.0, z)) * (1.0 + 0.08 * math.sin(z * 2.4))
    p.x *= r_profile
    p.y *= r_profile * 0.92
    p.z *= 1.18

    # 多阶晶体冰裂与棱脊位移（前端引导头嵌合区 z > 0.88 保持收拢平滑）
    front_damp = 1.0 - max(0.0, min(1.0, (z - 0.68) / 0.30)) * 0.72
    q1 = noise.noise(p * 1.9 + Vector((1.7, 3.1, 0.9)))
    q2 = noise.noise(p * 4.2 + Vector((-2.3, 1.4, 4.7)))
    q3 = abs(noise.noise(p * 8.6 + Vector((5.1, -3.2, 2.2))))  # 冰川锐利折痕脊线！
    ridge = (1.0 - q3) ** 2.2
    disp = (q1 * 0.16 + q2 * 0.085 - ridge * 0.095) * front_damp

    n_dir = p.normalized()
    co = p + n_dir * disp
    # 前端暗钢引导杯内部清空（z > 0.96 且径向在杯口内时压平至 z=0.95），杜绝白冰穿模进暗钢镜头杯！
    if co.z > 0.95 and math.hypot(co.x, co.y) < 0.42:
        co.z = 0.95
    v.co = co

mesh_ice = bpy.data.meshes.new("YangIce_BodyMesh")
bm_ice.to_mesh(mesh_ice)
bm_ice.free()
# 启用平滑法线配合 Three.js 冰川裂纹片元着色器，彻底消除低模三角棋盘感，呈现真实蓝宝石晶莹冰岩！
for poly in mesh_ice.polygons:
    poly.use_smooth = True
obj_ice = bpy.data.objects.new("YangIce_Body", mesh_ice)
obj_ice.data.materials.append(mat_ice)
link_obj(obj_ice)

# ══════════════════════════════════════════════════════════════════════════════
# 3. 前端金属引导头（1:1 复刻图 2：宽喇叭形暗钢外罩 + 双圈红光导引环 + 中央光学雷达球 + 横梁！）
# ══════════════════════════════════════════════════════════════════════════════
def add_lathe(name, profile_rz, segs, mat):
    """profile_rz: list of (radius, z) along +Z axis"""
    bm = bmesh.new()
    rings = []
    for (r, z) in profile_rz:
        ring = []
        for s in range(segs):
            a = (s / segs) * math.tau
            ring.append(bm.verts.new((math.cos(a) * r, math.sin(a) * r, z)))
        rings.append(ring)
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for s in range(segs):
            ns = (s + 1) % segs
            bm.faces.new((r0[s], r0[ns], r1[ns], r1[s]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    m = bpy.data.meshes.new(name + "_Mesh")
    bm.to_mesh(m)
    bm.free()
    for p in m.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new(name, m)
    obj.data.materials.append(mat)
    return link_obj(obj)

# A) 暗钢外喇叭引导罩（嵌在冰岩最前端 z = 0.88 .. 1.30）
add_lathe("Guidance_OuterShroud", [
    (0.32, 0.82),
    (0.42, 0.98),
    (0.48, 1.24),
    (0.49, 1.29),
    (0.445, 1.29),
    (0.41, 1.18),
    (0.32, 1.06),
    (0.24, 1.02),
], 48, mat_metal_dark)

# B) 内层光学反射金属阶梯杯
add_lathe("Guidance_InnerCup", [
    (0.23, 1.02),
    (0.27, 1.16),
    (0.25, 1.18),
    (0.18, 1.08),
    (0.15, 1.04),
], 40, mat_metal_mid)

# C) 双圈猩红光学引导发光环（1:1 复刻图 2 内外两圈标志性绯红导引光环！）
def add_torus_ring(name, major_r, minor_r, z_pos, mat):
    bm = bmesh.new()
    seg_u, seg_v = 48, 12
    grid = []
    for iu in range(seg_u):
        u = (iu / seg_u) * math.tau
        cu, su = math.cos(u), math.sin(u)
        ring = []
        for iv in range(seg_v):
            v = (iv / seg_v) * math.tau
            cv, sv = math.cos(v), math.sin(v)
            rr = major_r + cv * minor_r
            ring.append(bm.verts.new((cu * rr, su * rr, z_pos + sv * minor_r)))
        grid.append(ring)
    for iu in range(seg_u):
        ni = (iu + 1) % seg_u
        for iv in range(seg_v):
            nv = (iv + 1) % seg_v
            bm.faces.new((grid[iu][iv], grid[ni][iv], grid[ni][nv], grid[iu][nv]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    m = bpy.data.meshes.new(name + "_Mesh")
    bm.to_mesh(m)
    bm.free()
    for p in m.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new(name, m)
    obj.data.materials.append(mat)
    return link_obj(obj)

add_torus_ring("Guidance_RedRingOuter", 0.34, 0.022, 1.13, mat_red_ring)
add_torus_ring("Guidance_RedRingInner", 0.21, 0.017, 1.10, mat_red_ring)

# D) 中央深黑光学传感器半球 + 标志性水平双支架横梁（1:1 复刻图 2 中心镜头！）
bm_lens = bmesh.new()
bmesh.ops.create_uvsphere(bm_lens, u_segments=28, v_segments=16, radius=0.145)
bmesh.ops.translate(bm_lens, verts=bm_lens.verts, vec=(0, 0, 1.09))
m_lens = bpy.data.meshes.new("Guidance_LensMesh")
bm_lens.to_mesh(m_lens)
bm_lens.free()
for p in m_lens.polygons:
    p.use_smooth = True
obj_lens = bpy.data.objects.new("Guidance_SensorLens", m_lens)
obj_lens.data.materials.append(mat_lens)
link_obj(obj_lens)

bm_bar = bmesh.new()
bmesh.ops.create_cube(bm_bar, size=1.0)
bmesh.ops.scale(bm_bar, verts=bm_bar.verts, vec=(0.44, 0.036, 0.032))
bmesh.ops.translate(bm_bar, verts=bm_bar.verts, vec=(0, 0, 1.16))
m_bar = bpy.data.meshes.new("Guidance_CrossbarMesh")
bm_bar.to_mesh(m_bar)
bm_bar.free()
obj_bar = bpy.data.objects.new("Guidance_Crossbar", m_bar)
obj_bar.data.materials.append(mat_metal_dark)
link_obj(obj_bar)

# ══════════════════════════════════════════════════════════════════════════════
# 4. 尾部重装 7 联推进器群（1:1 复刻图 2/3 镶嵌在冰块尾部的多座棱角厚重喷口！）
# ══════════════════════════════════════════════════════════════════════════════
def add_thruster_pod(name, pos, tilt_euler, outer_r, length):
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=8,
        radius1=outer_r * 0.82,   # -Z 喷口端
        radius2=outer_r * 1.08,   # +Z 嵌入冰体基座端
        depth=length,
    )
    m = bpy.data.meshes.new(name + "_Mesh")
    bm.to_mesh(m)
    bm.free()
    obj = bpy.data.objects.new(name, m)
    obj.location = pos
    obj.rotation_euler = tilt_euler
    obj.data.materials.append(mat_metal_mid)
    link_obj(obj)

    # 喷口内部炽蓝核心盘
    bm_c = bmesh.new()
    bmesh.ops.create_cone(bm_c, cap_ends=True, segments=12, radius1=outer_r * 0.62, radius2=outer_r * 0.62, depth=0.05)
    bmesh.ops.translate(bm_c, verts=bm_c.verts, vec=(0, 0, -length * 0.48))
    mc = bpy.data.meshes.new(name + "_CoreMesh")
    bm_c.to_mesh(mc)
    bm_c.free()
    oc = bpy.data.objects.new(name + "_Core", mc)
    oc.location = pos
    oc.rotation_euler = tilt_euler
    oc.data.materials.append(mat_thruster_glow)
    link_obj(oc)

# 中央主推进喷口
add_thruster_pod("Thruster_Center", (0.0, 0.0, -1.16), (0.0, 0.0, 0.0), 0.28, 0.46)
# 6 座环绕冰尾外沿斜出的重装副推进器舱块（匹配图 2 右侧棱角凸出的推进块！）
for k in range(6):
    ang = (k / 6) * math.tau + 0.25
    px = math.cos(ang) * 0.44
    py = math.sin(ang) * 0.40
    pz = -0.96 - (k % 2) * 0.07
    add_thruster_pod(
        f"Thruster_Pod_{k}",
        (px, py, pz),
        (-math.sin(ang) * 0.16, math.cos(ang) * 0.16, ang),
        0.18,
        0.44,
    )

# 5. 导出 GLB（export_yup=False 保持原样坐标系：+Z 严格朝向前端红环引导头，-Z 严格朝向 7 联推进尾焰！）
os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=OUT_PATH,
    export_format='GLB',
    export_yup=False,
    export_apply=True,
    export_normals=True,
)
print(f"EXPORTED: {OUT_PATH} ({os.path.getsize(OUT_PATH):,} bytes)")
